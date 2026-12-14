package com.antariksha.observatory;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Native streaming asset & OpenSpace catalog engine for Antariksha Android.
 * Serves all 1.21 GB Play Asset Delivery packs directly inside Capacitor WebView
 * (same-origin https://localhost/) with HTTP Byte-Range support for DE430 SPICE
 * and bounded-memory streaming for multi-million-point catalogs (SDSS, Milky Way).
 */
public class AntarikshaAssetEngine {

    private static final double[][] GALACTIC_TO_J2000 = {
        { -0.054875539390,  0.494109453633, -0.867666135681 },
        { -0.873437104725, -0.444829594298, -0.198076389622 },
        { -0.483834991775,  0.746982248696,  0.455983794523 },
    };

    private static final double[][] SUPERGALACTIC_TO_GALACTIC = {
        { -0.7357425748, -0.074553778365, 0.67314530211 },
        {  0.67726129641, -0.080991471307, 0.73127116582 },
        {  0.0,           0.9939225904,   0.11008126223 },
    };

    private final AssetManager assets;
    private JSONObject metadata;
    private Map<String, String> constellationLookup = new HashMap<>();
    private Set<String> zodiacSet = new HashSet<>();
    private Map<String, String> abbrToCardId = new HashMap<>();

    private volatile byte[] cachedConstellationsJson = null;

    // Keep at most 1 heavy catalog (>150k rows) or 2 light catalogs cached in native memory
    private String cachedCatalogId = null;
    private CatalogTable cachedCatalogData = null;

    public AntarikshaAssetEngine(Context context) {
        this.assets = context.getAssets();
        loadStaticConfig();
    }

    private void loadStaticConfig() {
        try {
            String metaRaw = readAssetText("public/data/atlas_metadata.json");
            if (metaRaw != null) {
                metadata = new JSONObject(metaRaw);
                JSONObject cl = metadata.optJSONObject("constellationLookup");
                if (cl != null) {
                    JSONArray keys = cl.names();
                    if (keys != null) {
                        for (int i = 0; i < keys.length(); i++) {
                            String k = keys.getString(i);
                            constellationLookup.put(k, cl.getString(k));
                        }
                    }
                }
                JSONArray zod = metadata.optJSONArray("zodiacConstellations");
                if (zod != null) {
                    for (int i = 0; i < zod.length(); i++) {
                        zodiacSet.add(zod.getString(i));
                    }
                }
            }
            String skyRaw = readAssetText("public/data/v2_cards/sky_catalog.json");
            if (skyRaw != null) {
                JSONObject sky = new JSONObject(skyRaw);
                JSONObject m = sky.optJSONObject("abbrToCardId");
                if (m != null) {
                    JSONArray keys = m.names();
                    if (keys != null) {
                        for (int i = 0; i < keys.length(); i++) {
                            String k = keys.getString(i);
                            abbrToCardId.put(k, m.getString(k));
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
    }

    public WebResourceResponse intercept(WebResourceRequest request) {
        if (request == null || request.getUrl() == null) return null;
        Uri url = request.getUrl();
        String host = url.getHost();
        if (host != null && !host.equals("localhost") && !host.equals("127.0.0.1")) {
            return null;
        }
        String path = url.getPath();
        if (path == null) return null;

        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return new WebResourceResponse("text/plain", "utf-8", 204, "No Content", baseHeaders(),
                new ByteArrayInputStream(new byte[0]));
        }

        if (path.startsWith("/data/openspace-0.22.1/")) {
            return serveAsset(path.substring(1), request);
        }
        if (path.equals("/api/openspace/asset-range")) {
            return serveAssetRange(url);
        }
        if (path.equals("/api/openspace/constellations")) {
            return serveConstellations();
        }
        if (path.equals("/api/openspace/universe")) {
            return serveUniverse(url);
        }
        if (path.equals("/api/openspace/universe-names")) {
            return serveUniverseNames(url);
        }
        return null;
    }

    private Map<String, String> baseHeaders() {
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Access-Control-Allow-Headers", "Range, Content-Type");
        h.put("Cache-Control", "no-store");
        return h;
    }

    private WebResourceResponse jsonResp(int status, String reason, byte[] bytes) {
        Map<String, String> h = baseHeaders();
        h.put("Content-Length", String.valueOf(bytes.length));
        return new WebResourceResponse(
            "application/json", "utf-8", status, reason, h, new ByteArrayInputStream(bytes)
        );
    }

    private WebResourceResponse jsonError(int status, String msg) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("error", msg);
            return jsonResp(status, "Error", obj.toString().getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            return jsonResp(status, "Error", "{\"error\":\"Error\"}".getBytes(StandardCharsets.UTF_8));
        }
    }

    private WebResourceResponse serveAssetRange(Uri url) {
        String rawPath = url.getQueryParameter("path");
        if (rawPath == null || rawPath.isEmpty()) {
            return jsonError(400, "Missing asset path");
        }
        String rel = rawPath.startsWith("/") ? rawPath.substring(1) : rawPath;
        if (!rel.startsWith("data/openspace-0.22.1/") || rel.contains("..") || rel.contains("\\")) {
            return jsonError(404, "Asset path out of scope");
        }
        long offset = 0L;
        int length = 1024;
        try {
            String offS = url.getQueryParameter("offset");
            String lenS = url.getQueryParameter("length");
            if (offS != null) offset = Math.max(0L, Long.parseLong(offS));
            if (lenS != null) length = Math.max(1, Math.min(2 * 1024 * 1024, Integer.parseInt(lenS)));
        } catch (NumberFormatException e) {
            return jsonError(400, "Invalid range parameters");
        }

        byte[] buf = new byte[length];
        int totalRead = 0;
        try (AssetFileDescriptor afd = assets.openFd(rel);
             FileInputStream fis = afd.createInputStream()) {
            long fileLen = afd.getLength();
            if (fileLen >= 0 && offset >= fileLen) {
                return jsonError(416, "Range beyond EOF");
            }
            int toRead = fileLen >= 0 ? (int) Math.min(length, fileLen - offset) : length;
            skipFully(fis, offset);
            while (totalRead < toRead) {
                int n = fis.read(buf, totalRead, toRead - totalRead);
                if (n < 0) break;
                totalRead += n;
            }
        } catch (IOException compressedOrMissing) {
            totalRead = 0;
            try (InputStream is = assets.open(rel)) {
                skipFully(is, offset);
                while (totalRead < length) {
                    int n = is.read(buf, totalRead, length - totalRead);
                    if (n < 0) break;
                    totalRead += n;
                }
            } catch (IOException notFound) {
                return jsonError(404, "Asset not found: " + rel);
            }
        }

        byte[] out = (totalRead == buf.length) ? buf : Arrays.copyOf(buf, totalRead);
        return new WebResourceResponse("application/octet-stream", null, 200, "OK", baseHeaders(),
            new ByteArrayInputStream(out));
    }

    private WebResourceResponse serveAsset(String assetRelPath, WebResourceRequest request) {
        if (assetRelPath.contains("..") || assetRelPath.contains("\\")) {
            return jsonError(404, "Not found");
        }
        String mime = guessMime(assetRelPath);
        String rangeHdr = null;
        Map<String, String> reqHeaders = request.getRequestHeaders();
        if (reqHeaders != null) {
            for (Map.Entry<String, String> e : reqHeaders.entrySet()) {
                if ("range".equalsIgnoreCase(e.getKey())) {
                    rangeHdr = e.getValue();
                    break;
                }
            }
        }

        if (rangeHdr != null && rangeHdr.startsWith("bytes=")) {
            try {
                AssetFileDescriptor afd = assets.openFd(assetRelPath);
                long total = afd.getLength();
                String spec = rangeHdr.substring(6).split(",")[0].trim();
                int dash = spec.indexOf('-');
                long start = dash > 0 ? Long.parseLong(spec.substring(0, dash)) : 0L;
                long end = (dash >= 0 && dash < spec.length() - 1)
                    ? Long.parseLong(spec.substring(dash + 1))
                    : (total - 1);
                start = Math.max(0, Math.min(start, total - 1));
                end = Math.max(start, Math.min(end, total - 1));
                long len = end - start + 1;

                FileInputStream fis = afd.createInputStream();
                skipFully(fis, start);
                InputStream bounded = new BoundedAssetStream(fis, afd, len);
                Map<String, String> h = baseHeaders();
                h.put("Accept-Ranges", "bytes");
                h.put("Content-Range", "bytes " + start + "-" + end + "/" + total);
                String enc = mime.startsWith("text/") || mime.contains("json") || mime.contains("svg") ? "utf-8" : null;
                return new WebResourceResponse(mime, enc, 206, "Partial Content", h, bounded);
            } catch (IOException fallback) {
                // Fall through if asset is compressed inside APK
            }
        }

        try {
            InputStream stream = assets.open(assetRelPath);
            Map<String, String> h = baseHeaders();
            h.put("Accept-Ranges", "bytes");
            String enc = mime.startsWith("text/") || mime.contains("json") || mime.contains("svg") ? "utf-8" : null;
            return new WebResourceResponse(mime, enc, 200, "OK", h, stream);
        } catch (IOException notFound) {
            return jsonError(404, "Asset not found: " + assetRelPath);
        }
    }

    private static void skipFully(InputStream in, long bytesToSkip) throws IOException {
        long remaining = bytesToSkip;
        byte[] scratch = new byte[8192];
        while (remaining > 0) {
            long skipped = in.skip(remaining);
            if (skipped > 0) {
                remaining -= skipped;
                continue;
            }
            int read = in.read(scratch, 0, (int) Math.min(scratch.length, remaining));
            if (read < 0) break;
            remaining -= read;
        }
    }

    private static class BoundedAssetStream extends InputStream {
        private final FileInputStream inner;
        private final AssetFileDescriptor afd;
        private long remaining;

        BoundedAssetStream(FileInputStream inner, AssetFileDescriptor afd, long len) {
            this.inner = inner;
            this.afd = afd;
            this.remaining = len;
        }

        @Override
        public int read() throws IOException {
            if (remaining <= 0) return -1;
            int b = inner.read();
            if (b >= 0) remaining--;
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (remaining <= 0) return -1;
            int toRead = (int) Math.min(len, remaining);
            int n = inner.read(b, off, toRead);
            if (n > 0) remaining -= n;
            return n;
        }

        @Override
        public void close() throws IOException {
            try {
                inner.close();
            } finally {
                afd.close();
            }
        }
    }

    private String readAssetText(String rel) {
        try (InputStream is = assets.open(rel);
             BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line).append('\n');
            }
            return sb.toString();
        } catch (IOException e) {
            return null;
        }
    }

    private static String guessMime(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".glb")) return "model/gltf-binary";
        if (lower.endsWith(".gltf")) return "model/gltf+json";
        if (lower.endsWith(".fbx")) return "application/octet-stream";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "text/javascript";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".bsp")) return "application/octet-stream";
        if (lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".dat") || lower.endsWith(".speck") || lower.endsWith(".off") || lower.endsWith(".label")) {
            return "text/plain";
        }
        return "application/octet-stream";
    }

    private static double[] galacticToEquatorial(double gx, double gy, double gz) {
        double ex = GALACTIC_TO_J2000[0][0] * gx + GALACTIC_TO_J2000[0][1] * gy + GALACTIC_TO_J2000[0][2] * gz;
        double ey = GALACTIC_TO_J2000[1][0] * gx + GALACTIC_TO_J2000[1][1] * gy + GALACTIC_TO_J2000[1][2] * gz;
        double ez = GALACTIC_TO_J2000[2][0] * gx + GALACTIC_TO_J2000[2][1] * gy + GALACTIC_TO_J2000[2][2] * gz;
        double rad = Math.sqrt(ex * ex + ey * ey + ez * ez);
        if (rad == 0) rad = 1.0;
        double ra = Math.toDegrees(Math.atan2(ey, ex)) % 360.0;
        if (ra < 0) ra += 360.0;
        double dec = Math.toDegrees(Math.asin(Math.max(-1.0, Math.min(1.0, ez / rad))));
        return new double[]{ra, dec};
    }

    private static double[] j2000UnitFromGalactic(double gx, double gy, double gz, double radius) {
        double[] rd = galacticToEquatorial(gx, gy, gz);
        double ra = Math.toRadians(rd[0]);
        double dec = Math.toRadians(rd[1]);
        return new double[]{
            radius * Math.cos(dec) * Math.cos(ra),
            radius * Math.sin(dec),
            -radius * Math.cos(dec) * Math.sin(ra)
        };
    }

    private static double[] supergalacticToGalactic(double x, double y, double z) {
        double[][] m = SUPERGALACTIC_TO_GALACTIC;
        return new double[]{
            m[0][0] * x + m[0][1] * y + m[0][2] * z,
            m[1][0] * x + m[1][1] * y + m[1][2] * z,
            m[2][0] * x + m[2][1] * y + m[2][2] * z,
        };
    }

    private WebResourceResponse serveConstellations() {
        byte[] ready = cachedConstellationsJson;
        if (ready != null) return jsonResp(200, "OK", ready);

        try {
            JSONArray lines = new JSONArray();
            JSONArray boundaries = new JSONArray();
            JSONArray figures = new JSONArray();
            JSONArray artwork = new JSONArray();

            // 1. IAU Boundaries (`bound_20.dat`)
            String boundPath = "data/openspace-0.22.1/sync/http/digitaluniverse_constellations_data/1/bound_20.dat";
            LinkedHashMap<String, List<double[]>> groups = new LinkedHashMap<>();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(assets.open(boundPath), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    String[] f = line.trim().split("\\s+");
                    if (f.length < 3) continue;
                    try {
                        double raH = Double.parseDouble(f[0]);
                        double decD = Double.parseDouble(f[1]);
                        String abbr = f[2].toUpperCase(Locale.ROOT);
                        double ra = Math.toRadians(raH * 15.0);
                        double dec = Math.toRadians(decD);
                        double[] pt = new double[]{
                            80.0 * Math.cos(dec) * Math.cos(ra),
                            80.0 * Math.sin(dec),
                            -80.0 * Math.cos(dec) * Math.sin(ra)
                        };
                        groups.computeIfAbsent(abbr, k -> new ArrayList<>()).add(pt);
                    } catch (NumberFormatException ignored) {}
                }
            } catch (IOException ignored) {}

            for (Map.Entry<String, List<double[]>> entry : groups.entrySet()) {
                String key = entry.getKey();
                List<double[]> pts = entry.getValue();
                if (pts.size() < 2) continue;
                boolean isZodiac = zodiacSet.contains(key);
                List<List<double[]>> segments = new ArrayList<>();
                List<double[]> curSeg = new ArrayList<>();
                curSeg.add(pts.get(0));
                for (int i = 1; i < pts.size(); i++) {
                    double[] prev = pts.get(i - 1);
                    double[] cur = pts.get(i);
                    double dist = Math.sqrt((prev[0]-cur[0])*(prev[0]-cur[0]) + (prev[1]-cur[1])*(prev[1]-cur[1]) + (prev[2]-cur[2])*(prev[2]-cur[2]));
                    if (dist > 20.0) {
                        segments.add(curSeg);
                        curSeg = new ArrayList<>();
                    }
                    curSeg.add(cur);
                }
                segments.add(curSeg);

                for (List<double[]> seg : segments) {
                    if (seg.size() > 1) {
                        JSONArray jPts = new JSONArray();
                        for (double[] p : seg) {
                            jPts.put(new JSONArray().put(p[0]).put(p[1]).put(p[2]));
                        }
                        JSONObject rec = new JSONObject();
                        rec.put("id", key);
                        rec.put("zodiac", isZodiac);
                        rec.put("points", jPts);
                        lines.put(rec);
                        boundaries.put(rec);
                    }
                }

                double sx = 0, sy = 0, sz = 0;
                for (double[] p : pts) {
                    sx += p[0]; sy += p[1]; sz += p[2];
                }
                sx /= pts.size(); sy /= pts.size(); sz /= pts.size();
                double len = Math.sqrt(sx * sx + sy * sy + sz * sz);
                if (len == 0) len = 1.0;

                JSONObject labelObj = new JSONObject();
                labelObj.put("id", key);
                labelObj.put("name", constellationLookup.getOrDefault(key, key));
                labelObj.put("abbr", key);
                String cid = abbrToCardId.get(key);
                if (cid != null) labelObj.put("cardId", cid);
                labelObj.put("zodiac", isZodiac);
                labelObj.put("centroid", new JSONArray().put(sx / len * 80.0).put(sy / len * 80.0).put(sz / len * 80.0));
                labelObj.put("label", true);
                lines.put(labelObj);
            }

            // 2. AMNH 3D Stick Figures (`constellation_lines.speck`)
            String figPath = "data/openspace-0.22.1/sync/http/digitaluniverse_constellations_data/3/constellation_lines.speck";
            try (BufferedReader br = new BufferedReader(new InputStreamReader(assets.open(figPath), StandardCharsets.UTF_8))) {
                boolean inMesh = false, skipCount = false;
                int curColor = 1;
                String curId = "";
                List<double[]> curPts = new ArrayList<>();
                String raw;
                while ((raw = br.readLine()) != null) {
                    String s = raw.trim();
                    if (s.isEmpty() || s.startsWith("#")) continue;
                    if (s.startsWith("mesh ")) {
                        inMesh = true;
                        skipCount = true;
                        curPts = new ArrayList<>();
                        curId = "";
                        curColor = 1;
                        String[] parts = s.split("\\s+");
                        for (int i = 0; i < parts.length - 1; i++) {
                            if ("-c".equals(parts[i])) {
                                try { curColor = Integer.parseInt(parts[i + 1]); } catch (NumberFormatException ignored) {}
                            }
                        }
                        continue;
                    }
                    if (inMesh) {
                        if (s.startsWith("}")) {
                            if (curPts.size() > 1) {
                                String abbr = curId.isEmpty() ? "UNK" : curId.toUpperCase(Locale.ROOT);
                                JSONArray jPts = new JSONArray();
                                for (double[] p : curPts) jPts.put(new JSONArray().put(p[0]).put(p[1]).put(p[2]));
                                JSONObject fig = new JSONObject();
                                fig.put("id", abbr);
                                fig.put("name", constellationLookup.getOrDefault(abbr, abbr));
                                fig.put("zodiac", curColor == 2 || zodiacSet.contains(abbr));
                                fig.put("points", jPts);
                                figures.put(fig);
                            }
                            inMesh = false;
                            continue;
                        }
                        if (s.startsWith("id ")) {
                            String[] parts = s.split("\\s+");
                            if (parts.length > 1) curId = parts[1];
                            continue;
                        }
                        int hash = s.indexOf('#');
                        String dataPart = (hash >= 0 ? s.substring(0, hash) : s).trim();
                        String[] tokens = dataPart.isEmpty() ? new String[0] : dataPart.split("\\s+");
                        if (skipCount && tokens.length == 1 && tokens[0].chars().allMatch(Character::isDigit)) {
                            skipCount = false;
                            continue;
                        }
                        skipCount = false;
                        if (tokens.length >= 3) {
                            try {
                                double gx = Double.parseDouble(tokens[0]);
                                double gy = Double.parseDouble(tokens[1]);
                                double gz = Double.parseDouble(tokens[2]);
                                curPts.add(j2000UnitFromGalactic(gx, gy, gz, 80.5));
                            } catch (NumberFormatException ignored) {}
                        }
                    }
                }
            } catch (IOException ignored) {}

            // 3. Sky artwork plates (`constellation_data.csv`)
            String csvPath = "data/openspace-0.22.1/sync/http/constellation_images/4/constellation_data.csv";
            try (BufferedReader br = new BufferedReader(new InputStreamReader(assets.open(csvPath), StandardCharsets.UTF_8))) {
                br.readLine(); // skip header
                String line;
                while ((line = br.readLine()) != null) {
                    List<String> row = parseCsvLine(line);
                    if (row.size() < 12) continue;
                    String group = row.get(0).trim();
                    String abbr = row.get(1).trim().toUpperCase(Locale.ROOT);
                    String cname = row.get(2).trim();
                    String imgName = row.get(7).trim();
                    try {
                        double gx = Double.parseDouble(row.get(3));
                        double gy = Double.parseDouble(row.get(4));
                        double gz = Double.parseDouble(row.get(5));
                        double scale = Double.parseDouble(row.get(6));
                        double rx = Double.parseDouble(row.get(8));
                        double ry = Double.parseDouble(row.get(9));
                        double rz = Double.parseDouble(row.get(10));
                        double[] pos = j2000UnitFromGalactic(gx, gy, gz, 90.0);
                        JSONObject art = new JSONObject();
                        art.put("id", abbr);
                        art.put("name", constellationLookup.getOrDefault(abbr, cname.isEmpty() ? abbr : cname));
                        art.put("group", group.isEmpty() ? "all" : group);
                        art.put("zodiac", "zodiac".equals(group) || zodiacSet.contains(abbr));
                        art.put("origin", row.size() > 12 ? row.get(12).trim() : "");
                        art.put("imageUrl", "/data/openspace-0.22.1/sync/http/constellation_images/4/" + imgName);
                        art.put("position", new JSONArray().put(pos[0]).put(pos[1]).put(pos[2]));
                        art.put("scale", scale);
                        art.put("rot", new JSONArray().put(rx).put(ry).put(rz));
                        artwork.put(art);
                    } catch (NumberFormatException ignored) {}
                }
            } catch (IOException ignored) {}

            JSONObject out = new JSONObject();
            out.put("lines", lines);
            out.put("boundaries", boundaries);
            out.put("figures", figures);
            out.put("artwork", artwork);
            out.put("frame", "J2000");
            out.put("source", "OpenSpace IAU boundaries, AMNH constellation figures, and illustrated sky plates");
            byte[] encoded = out.toString().getBytes(StandardCharsets.UTF_8);
            cachedConstellationsJson = encoded;
            return jsonResp(200, "OK", encoded);
        } catch (Exception e) {
            return jsonError(500, "Constellation parse failed: " + e.getMessage());
        }
    }

    private static List<String> parseCsvLine(String line) {
        List<String> out = new ArrayList<>();
        StringBuilder sb = new StringBuilder();
        boolean inQ = false;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (inQ) {
                if (c == '"' && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    sb.append('"');
                    i++;
                } else if (c == '"') {
                    inQ = false;
                } else {
                    sb.append(c);
                }
            } else if (c == '"') {
                inQ = true;
            } else if (c == ',') {
                out.add(sb.toString());
                sb.setLength(0);
            } else {
                sb.append(c);
            }
        }
        out.add(sb.toString());
        return out;
    }

    // Memory-compact primitive columnar store for massive catalogs (SDSS 2.86M points ~ 35 MB RAM)
    private static final class CatalogTable {
        String label;
        String unit;
        String frame;
        int count = 0;
        int capacity = 4096;
        float[] xs = new float[capacity];
        float[] ys = new float[capacity];
        float[] zs = new float[capacity];
        String[] names = new String[capacity];
        String[] properNames = null;

        // Compact optional arrays only allocated when catalog actually carries fields
        float[] extras0 = null; // colorIndex / discoveryMethod / red / proxMpc
        float[] extras1 = null; // luminosity / discoveryYear / green / diamKpc
        float[] extras2 = null; // absMag / planetCount / blue
        float[] extras3 = null; // appMag
        String[] texFiles = null;
        float[] orient6 = null; // flattened 6 floats per galaxy row

        double maxRadius = 0.0;

        void ensureSpace() {
            if (count < capacity) return;
            int next = capacity + Math.min(capacity, 262144);
            xs = Arrays.copyOf(xs, next);
            ys = Arrays.copyOf(ys, next);
            zs = Arrays.copyOf(zs, next);
            names = Arrays.copyOf(names, next);
            if (properNames != null) properNames = Arrays.copyOf(properNames, next);
            if (extras0 != null) extras0 = Arrays.copyOf(extras0, next);
            if (extras1 != null) extras1 = Arrays.copyOf(extras1, next);
            if (extras2 != null) extras2 = Arrays.copyOf(extras2, next);
            if (extras3 != null) extras3 = Arrays.copyOf(extras3, next);
            if (texFiles != null) texFiles = Arrays.copyOf(texFiles, next);
            if (orient6 != null) orient6 = Arrays.copyOf(orient6, next * 6);
            capacity = next;
        }
    }

    private synchronized CatalogTable getOrLoadCatalog(String catalogId) throws IOException {
        if (catalogId.equals(cachedCatalogId) && cachedCatalogData != null) {
            return cachedCatalogData;
        }
        // Release previous heavy catalog before loading next one so peak RAM stays tight
        cachedCatalogId = null;
        cachedCatalogData = null;

        JSONObject urls = metadata != null ? metadata.optJSONObject("pointCatalogUrls") : null;
        String urlPath = urls != null ? urls.optString(catalogId, "") : "";
        if (urlPath.isEmpty()) {
            throw new IOException("Unknown or unavailable universe dataset: " + catalogId);
        }
        String assetPath = urlPath.startsWith("/") ? urlPath.substring(1) : urlPath;

        String label = "Catalog object", unit = "pc", frame = "Galactic";
        JSONObject catMeta = metadata.optJSONObject("catalogMeta");
        JSONObject metaEntry = catMeta != null ? catMeta.optJSONObject(catalogId) : null;
        if (metaEntry != null) {
            label = metaEntry.optString("label", label);
            unit = metaEntry.optString("unit", unit);
            frame = metaEntry.optString("frame", frame);
        } else {
            String low = catalogId.toLowerCase(Locale.ROOT);
            if (low.contains("tully") || low.contains("abell") || low.contains("clusters") || low.contains("home_speck")) {
                unit = "Mpc";
                frame = "Supergalactic";
            } else if (low.contains("qso") || low.contains("sdss") || low.contains("2mass") || low.contains("6df")
                || low.contains("2df") || low.contains("localdwarfs") || low.contains("exgal") || low.contains("superclust")
                || low.contains("voids") || low.contains("groups")) {
                unit = "Mpc";
            }
        }

        CatalogTable table = new CatalogTable();
        table.label = label;
        table.unit = unit;
        table.frame = frame;

        if ("milky-way".equals(catalogId)) {
            loadMilkyWay(assetPath, table);
        } else if (assetPath.toLowerCase(Locale.ROOT).endsWith(".label")) {
            loadLabelOnlyCatalog(assetPath, frame, table);
        } else if ("star-orbits".equals(catalogId)) {
            loadStarOrbits(assetPath, frame, table);
        } else {
            loadSpeckCatalog(assetPath, catalogId, frame, table);
        }

        if ("stars".equals(catalogId)) {
            attachLabelFile(table, "data/openspace-0.22.1/sync/http/digitaluniverse_starlabels_speck/3/stars.label", "Galactic", 0.75);
            String altUrl = urls.optString("named-stars", "");
            if (!altUrl.isEmpty()) {
                attachLabelFile(table, altUrl.startsWith("/") ? altUrl.substring(1) : altUrl, "Galactic", 0.75);
            }
        } else {
            JSONObject lblUrls = metadata.optJSONObject("labelPathUrls");
            String lblUrl = lblUrls != null ? lblUrls.optString(catalogId, "") : "";
            if (!lblUrl.isEmpty()) {
                double tol = "Mpc".equals(unit) ? 0.08 : 0.75;
                attachLabelFile(table, lblUrl.startsWith("/") ? lblUrl.substring(1) : lblUrl, frame, tol);
            }
        }

        cachedCatalogId = catalogId;
        cachedCatalogData = table;
        return table;
    }

    private static final double[] POW10 = {
        1.0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16
    };

    private static int skipWs(String s, int i, int end) {
        while (i < end && s.charAt(i) <= ' ') i++;
        return i;
    }

    private static int nextTokEnd(String s, int i, int end) {
        while (i < end && s.charAt(i) > ' ') i++;
        return i;
    }

    private static boolean isAsciiNumberToken(String s, int start, int end) {
        if (start >= end) return false;
        int i = start;
        char c = s.charAt(i);
        if (c == '+' || c == '-') i++;
        if (i >= end) return false;
        boolean hasDigit = false, seenDot = false, seenExp = false;
        for (; i < end; i++) {
            c = s.charAt(i);
            if (c >= '0' && c <= '9') {
                hasDigit = true;
            } else if (c == '.' && !seenDot && !seenExp) {
                seenDot = true;
            } else if ((c == 'e' || c == 'E') && hasDigit && !seenExp) {
                seenExp = true;
                hasDigit = false;
                if (i + 1 < end && (s.charAt(i + 1) == '+' || s.charAt(i + 1) == '-')) i++;
            } else {
                return false;
            }
        }
        return hasDigit;
    }

    private static double parseFastDouble(String s, int start, int end) {
        if (start >= end) return Double.NaN;
        int i = start;
        boolean neg = false;
        char c = s.charAt(i);
        if (c == '-') { neg = true; i++; }
        else if (c == '+') { i++; }
        if (i >= end) return Double.NaN;

        long mant = 0;
        int fracDigits = 0;
        int sigDigits = 0;
        boolean seenDot = false;
        boolean hasDigits = false;
        for (; i < end; i++) {
            c = s.charAt(i);
            if (c >= '0' && c <= '9') {
                hasDigits = true;
                if (mant > 0 || c != '0') sigDigits++;
                if (sigDigits > 15) {
                    try { return Double.parseDouble(s.substring(start, end)); }
                    catch (NumberFormatException e) { return Double.NaN; }
                }
                mant = mant * 10 + (c - '0');
                if (seenDot) fracDigits++;
            } else if (c == '.' && !seenDot) {
                seenDot = true;
            } else if (c == 'e' || c == 'E') {
                try { return Double.parseDouble(s.substring(start, end)); }
                catch (NumberFormatException e) { return Double.NaN; }
            } else {
                return Double.NaN;
            }
        }
        if (!hasDigits) return Double.NaN;
        if (fracDigits >= POW10.length) {
            try { return Double.parseDouble(s.substring(start, end)); }
            catch (NumberFormatException e) { return Double.NaN; }
        }
        double v = mant / POW10[fracDigits];
        return neg ? -v : v;
    }

    private void loadMilkyWay(String assetPath, CatalogTable table) throws IOException {
        table.extras0 = new float[table.capacity];
        table.extras1 = new float[table.capacity];
        table.extras2 = new float[table.capacity];
        int total = 0;
        try (BufferedReader br = new BufferedReader(new InputStreamReader(assets.open(assetPath), StandardCharsets.UTF_8), 131072)) {
            br.readLine(); // COFF
            br.readLine(); // vertex count header
            String line;
            while ((line = br.readLine()) != null) {
                int len = line.length();
                int p = skipWs(line, 0, len);
                if (p >= len) continue;
                int e0 = nextTokEnd(line, p, len);
                int s1 = skipWs(line, e0, len); int e1 = nextTokEnd(line, s1, len);
                int s2 = skipWs(line, e1, len); int e2 = nextTokEnd(line, s2, len);
                int s3 = skipWs(line, e2, len); int e3 = nextTokEnd(line, s3, len);
                int s4 = skipWs(line, e3, len); int e4 = nextTokEnd(line, s4, len);
                int s5 = skipWs(line, e4, len); int e5 = nextTokEnd(line, s5, len);
                if (s5 >= e5) continue;
                total++;
                if (total % 10 != 0) continue;
                double x = parseFastDouble(line, p, e0);
                double y = parseFastDouble(line, s1, e1);
                double z = parseFastDouble(line, s2, e2);
                double r = parseFastDouble(line, s3, e3);
                double g = parseFastDouble(line, s4, e4);
                double b = parseFastDouble(line, s5, e5);
                if (!Double.isFinite(x) || !Double.isFinite(y) || !Double.isFinite(z)
                    || !Double.isFinite(r) || !Double.isFinite(g) || !Double.isFinite(b)) continue;
                table.ensureSpace();
                int idx = table.count++;
                table.xs[idx] = (float) x;
                table.ys[idx] = (float) y;
                table.zs[idx] = (float) z;
                table.names[idx] = "Milky Way point " + String.format(Locale.US, "%,d", total);
                table.extras0[idx] = (float) Math.min(1.0, Math.sqrt(Math.max(0.0, r) / 255.0));
                table.extras1[idx] = (float) Math.min(1.0, Math.sqrt(Math.max(0.0, g) / 255.0));
                table.extras2[idx] = (float) Math.min(1.0, Math.sqrt(Math.max(0.0, b) / 255.0));
                table.maxRadius = Math.max(table.maxRadius, Math.sqrt(x * x + y * y + z * z));
            }
        }
    }

    private void loadLabelOnlyCatalog(String assetPath, String frame, CatalogTable table) throws IOException {
        table.properNames = new String[table.capacity];
        try (BufferedReader br = new BufferedReader(new InputStreamReader(assets.open(assetPath), StandardCharsets.UTF_8), 65536)) {
            String line;
            while ((line = br.readLine()) != null) {
                int len = line.length();
                int p = skipWs(line, 0, len);
                if (p >= len) continue;
                int e0 = nextTokEnd(line, p, len);
                int s1 = skipWs(line, e0, len); int e1 = nextTokEnd(line, s1, len);
                int s2 = skipWs(line, e1, len); int e2 = nextTokEnd(line, s2, len);
                if (s2 >= e2) continue;
                double x = parseFastDouble(line, p, e0);
                double y = parseFastDouble(line, s1, e1);
                double z = parseFastDouble(line, s2, e2);
                if (!Double.isFinite(x) || !Double.isFinite(y) || !Double.isFinite(z)) continue;
                int cur = e2;
                int labelStart = -1;
                while (cur < len) {
                    int ts = skipWs(line, cur, len);
                    if (ts >= len) break;
                    int te = nextTokEnd(line, ts, len);
                    if (te - ts == 4 && line.regionMatches(ts, "text", 0, 4)) {
                        labelStart = skipWs(line, te, len);
                        break;
                    }
                    cur = te;
                }
                if (labelStart < 0 || labelStart >= len) continue;
                int labelEnd = len;
                while (labelEnd > labelStart && line.charAt(labelEnd - 1) <= ' ') labelEnd--;
                if (labelEnd <= labelStart) continue;
                String name = line.substring(labelStart, labelEnd);
                if ("Supergalactic".equals(frame)) {
                    double[] g = supergalacticToGalactic(x, y, z);
                    x = g[0]; y = g[1]; z = g[2];
                }
                table.ensureSpace();
                int idx = table.count++;
                table.xs[idx] = (float) x;
                table.ys[idx] = (float) y;
                table.zs[idx] = (float) z;
                table.names[idx] = name;
                table.properNames[idx] = name;
                table.maxRadius = Math.max(table.maxRadius, Math.sqrt(x * x + y * y + z * z));
            }
        }
    }

    private void loadStarOrbits(String primaryPath, String frame, CatalogTable table) throws IOException {
        String parentDir = primaryPath.substring(0, primaryPath.lastIndexOf('/'));
        String[] children = assets.list(parentDir);
        if (children == null) return;
        Arrays.sort(children);
        table.properNames = new String[table.capacity];
        ParsedLine scratch = new ParsedLine();
        for (String name : children) {
            if (!name.startsWith("starorbits-") || !name.endsWith(".speck")) continue;
            String starLabel = name.substring("starorbits-".length(), name.length() - ".speck".length()).replace('_', ' ');
            try (BufferedReader br = new BufferedReader(new InputStreamReader(assets.open(parentDir + "/" + name), StandardCharsets.UTF_8), 65536)) {
                String line;
                int step = 0;
                while ((line = br.readLine()) != null) {
                    if (!parseSpeckInto(line, "star-orbits", frame, null, false, scratch)) continue;
                    step++;
                    if (step % 10 != 1) continue;
                    table.ensureSpace();
                    int idx = table.count++;
                    table.xs[idx] = scratch.x;
                    table.ys[idx] = scratch.y;
                    table.zs[idx] = scratch.z;
                    table.names[idx] = scratch.name.isEmpty() ? starLabel : (starLabel + " (" + scratch.name + ")");
                    if (step == 1) table.properNames[idx] = starLabel;
                    table.maxRadius = Math.max(table.maxRadius, Math.sqrt(scratch.x*scratch.x + scratch.y*scratch.y + scratch.z*scratch.z));
                }
            }
        }
    }

    private void loadSpeckCatalog(String assetPath, String catalogId, String frame, CatalogTable table) throws IOException {
        boolean isStars = "stars".equals(catalogId);
        boolean isExo = "exoplanets".equals(catalogId);
        boolean isGal = "galaxies".equals(catalogId);
        boolean needExt = isStars || isExo || isGal;
        if (isStars) {
            table.extras0 = new float[table.capacity];
            table.extras1 = new float[table.capacity];
            table.extras2 = new float[table.capacity];
            table.extras3 = new float[table.capacity];
        } else if (isExo) {
            table.extras0 = new float[table.capacity];
            table.extras1 = new float[table.capacity];
            table.extras2 = new float[table.capacity];
        } else if (isGal) {
            table.extras0 = new float[table.capacity];
            table.extras1 = new float[table.capacity];
            table.texFiles = new String[table.capacity];
            table.orient6 = new float[table.capacity * 6];
        }

        Map<Integer, String> texMap = isGal ? new HashMap<>() : null;
        ParsedLine scratch = new ParsedLine();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(assets.open(assetPath), StandardCharsets.UTF_8), 131072)) {
            String raw;
            while ((raw = br.readLine()) != null) {
                int len = raw.length();
                int p = skipWs(raw, 0, len);
                if (p >= len) continue;
                if (isGal && raw.regionMatches(p, "texture ", 0, 8)) {
                    String[] parts = raw.substring(p).trim().split("\\s+");
                    if (parts.length >= 3) {
                        try {
                            texMap.put(Integer.parseInt(parts[1]), parts[2]);
                        } catch (NumberFormatException ignored) {}
                    }
                    continue;
                }
                if (!parseSpeckInto(raw, catalogId, frame, texMap, needExt, scratch)) continue;
                table.ensureSpace();
                int idx = table.count++;
                table.xs[idx] = scratch.x;
                table.ys[idx] = scratch.y;
                table.zs[idx] = scratch.z;
                table.names[idx] = scratch.name.isEmpty() ? null : scratch.name;
                double rad = Math.sqrt((double) scratch.x * scratch.x + (double) scratch.y * scratch.y + (double) scratch.z * scratch.z);
                if (rad > table.maxRadius) table.maxRadius = rad;
                if (isStars) {
                    table.extras0[idx] = scratch.nExt > 0 ? scratch.ext[0] : 0.65f;
                    table.extras1[idx] = scratch.nExt > 1 ? scratch.ext[1] : Float.NaN;
                    table.extras2[idx] = scratch.nExt > 2 ? scratch.ext[2] : Float.NaN;
                    table.extras3[idx] = scratch.nExt > 3 ? scratch.ext[3] : 8.0f;
                } else if (isExo) {
                    table.extras0[idx] = scratch.nExt > 0 ? scratch.ext[0] : 0f;
                    table.extras1[idx] = scratch.nExt > 1 ? scratch.ext[1] : 0f;
                    table.extras2[idx] = scratch.nExt > 2 ? scratch.ext[2] : 0f;
                } else if (isGal) {
                    table.extras0[idx] = scratch.nExt > 1 ? Math.round(scratch.ext[1] * 100f) / 100f : 8.0f;
                    table.extras1[idx] = scratch.nExt > 3 ? Math.round(scratch.ext[3] * 100f) / 100f : 18.0f;
                    if (scratch.texFile != null) table.texFiles[idx] = scratch.texFile;
                    if (scratch.hasOrient) {
                        int base = idx * 6;
                        System.arraycopy(scratch.orient, 0, table.orient6, base, 6);
                    } else {
                        table.orient6[idx * 6] = Float.NaN;
                    }
                }
            }
        }

        // For stars catalog, sort brightest stars first using primitive int indices (zero boxing)
        if (isStars && table.count > 1) {
            int[] order = new int[table.count];
            for (int i = 0; i < table.count; i++) order[i] = i;
            quickSortStars(order, table.extras3, 0, table.count - 1);
            reorderTable(table, order);
        }
    }

    private static void quickSortStars(int[] order, float[] keys, int lo, int hi) {
        if (lo >= hi) return;
        float pivot = keys[order[(lo + hi) >>> 1]];
        int i = lo, j = hi;
        while (i <= j) {
            while (keys[order[i]] < pivot) i++;
            while (keys[order[j]] > pivot) j--;
            if (i <= j) {
                int tmp = order[i]; order[i] = order[j]; order[j] = tmp;
                i++; j--;
            }
        }
        if (lo < j) quickSortStars(order, keys, lo, j);
        if (i < hi) quickSortStars(order, keys, i, hi);
    }

    private static void reorderTable(CatalogTable t, int[] order) {
        float[] nxs = new float[t.count], nys = new float[t.count], nzs = new float[t.count];
        String[] nNames = new String[t.count];
        float[] ne0 = new float[t.count], ne1 = new float[t.count], ne2 = new float[t.count], ne3 = new float[t.count];
        for (int i = 0; i < t.count; i++) {
            int src = order[i];
            nxs[i] = t.xs[src]; nys[i] = t.ys[src]; nzs[i] = t.zs[src];
            nNames[i] = t.names[src];
            ne0[i] = t.extras0[src]; ne1[i] = t.extras1[src]; ne2[i] = t.extras2[src]; ne3[i] = t.extras3[src];
        }
        t.xs = nxs; t.ys = nys; t.zs = nzs; t.names = nNames;
        t.extras0 = ne0; t.extras1 = ne1; t.extras2 = ne2; t.extras3 = ne3;
        t.capacity = t.count;
    }

    private void attachLabelFile(CatalogTable table, String assetPath, String frame, double tol) {
        if (table.count == 0) return;
        double cell = Math.max(0.5, tol * 1.5);
        Map<Long, List<LabelPt>> grid = new HashMap<>();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(assets.open(assetPath), StandardCharsets.UTF_8), 65536)) {
            String line;
            while ((line = br.readLine()) != null) {
                int len = line.length();
                int p = skipWs(line, 0, len);
                if (p >= len) continue;
                int e0 = nextTokEnd(line, p, len);
                int s1 = skipWs(line, e0, len); int e1 = nextTokEnd(line, s1, len);
                int s2 = skipWs(line, e1, len); int e2 = nextTokEnd(line, s2, len);
                if (s2 >= e2) continue;
                double x = parseFastDouble(line, p, e0), y = parseFastDouble(line, s1, e1), z = parseFastDouble(line, s2, e2);
                if (!Double.isFinite(x) || !Double.isFinite(y) || !Double.isFinite(z)) continue;
                int cur = e2, labelStart = -1;
                while (cur < len) {
                    int ts = skipWs(line, cur, len);
                    if (ts >= len) break;
                    int te = nextTokEnd(line, ts, len);
                    if (te - ts == 4 && line.regionMatches(ts, "text", 0, 4)) {
                        labelStart = skipWs(line, te, len);
                        break;
                    }
                    cur = te;
                }
                if (labelStart < 0 || labelStart >= len) continue;
                int labelEnd = len;
                while (labelEnd > labelStart && line.charAt(labelEnd - 1) <= ' ') labelEnd--;
                if (labelEnd <= labelStart) continue;
                String name = line.substring(labelStart, labelEnd);
                if ("Supergalactic".equals(frame)) {
                    double[] g = supergalacticToGalactic(x, y, z);
                    x = g[0]; y = g[1]; z = g[2];
                }
                long key = packCell((int) Math.floor(x / cell), (int) Math.floor(y / cell), (int) Math.floor(z / cell));
                grid.computeIfAbsent(key, k -> new ArrayList<>()).add(new LabelPt(x, y, z, name));
            }
        } catch (IOException ignored) {
            return;
        }
        if (grid.isEmpty()) return;
        if (table.properNames == null) table.properNames = new String[table.capacity];
        double tolSq = tol * tol;
        for (int i = 0; i < table.count; i++) {
            if (table.properNames[i] != null) continue;
            double x = table.xs[i], y = table.ys[i], z = table.zs[i];
            int bx = (int) Math.floor(x / cell), by = (int) Math.floor(y / cell), bz = (int) Math.floor(z / cell);
            String best = null;
            double bestDist = tolSq;
            for (int dx = -1; dx <= 1; dx++) {
                for (int dy = -1; dy <= 1; dy++) {
                    for (int dz = -1; dz <= 1; dz++) {
                        List<LabelPt> bucket = grid.get(packCell(bx + dx, by + dy, bz + dz));
                        if (bucket == null) continue;
                        for (LabelPt lp : bucket) {
                            double d = (x - lp.x)*(x - lp.x) + (y - lp.y)*(y - lp.y) + (z - lp.z)*(z - lp.z);
                            if (d <= bestDist) { bestDist = d; best = lp.name; }
                        }
                    }
                }
            }
            if (best != null) table.properNames[i] = best;
        }
    }

    private static long packCell(int x, int y, int z) {
        return (((long) (x & 0xFFFFF)) << 40) | (((long) (y & 0xFFFFF)) << 20) | ((long) (z & 0xFFFFF));
    }

    private static final class LabelPt {
        final double x, y, z;
        final String name;
        LabelPt(double x, double y, double z, String name) { this.x = x; this.y = y; this.z = z; this.name = name; }
    }

    private static final class ParsedLine {
        float x, y, z;
        String name = "";
        final float[] ext = new float[16];
        int nExt = 0;
        String texFile = null;
        boolean hasOrient = false;
        final float[] orient = new float[6];

        void reset() {
            name = "";
            nExt = 0;
            texFile = null;
            hasOrient = false;
        }
    }

    private boolean parseSpeckInto(String s, String catalogId, String frame, Map<Integer, String> texMap, boolean needExt, ParsedLine out) {
        out.reset();
        int len = s.length();
        int p = skipWs(s, 0, len);
        if (p >= len) return false;
        char first = s.charAt(p);
        if (first == '#') return false;
        if (s.regionMatches(p, "datavar", 0, 7) || s.regionMatches(p, "texture", 0, 7)
            || s.regionMatches(p, "polyorivar", 0, 10) || s.regionMatches(p, "maxcomment", 0, 10)) {
            return false;
        }

        int hash = s.indexOf('#', p);
        int dataEnd = (hash >= 0 ? hash : len);
        while (dataEnd > p && s.charAt(dataEnd - 1) <= ' ') dataEnd--;
        if (dataEnd <= p) return false;

        int e0 = nextTokEnd(s, p, dataEnd);
        int s1 = skipWs(s, e0, dataEnd); int e1 = nextTokEnd(s, s1, dataEnd);
        int s2 = skipWs(s, e1, dataEnd); int e2 = nextTokEnd(s, s2, dataEnd);
        if (s2 >= e2) return false;

        double x = parseFastDouble(s, p, e0);
        double y = parseFastDouble(s, s1, e1);
        double z = parseFastDouble(s, s2, e2);
        if (!Double.isFinite(x) || !Double.isFinite(y) || !Double.isFinite(z)) return false;

        int cur = e2;
        int inlineStart = -1;
        if (needExt || hash < 0) {
            while (cur < dataEnd) {
                int ts = skipWs(s, cur, dataEnd);
                if (ts >= dataEnd) break;
                int te = nextTokEnd(s, ts, dataEnd);
                if (needExt) {
                    double dv = parseFastDouble(s, ts, te);
                    if (!Double.isNaN(dv) || s.regionMatches(true, ts, "nan", 0, 3)) {
                        if (out.nExt < out.ext.length) out.ext[out.nExt++] = (float) dv;
                    } else {
                        inlineStart = ts;
                        break;
                    }
                } else {
                    if (!isAsciiNumberToken(s, ts, te)) {
                        inlineStart = ts;
                        break;
                    }
                }
                cur = te;
            }
        }

        if (hash >= 0) {
            int cs = skipWs(s, hash + 1, len);
            int ce = len;
            while (ce > cs && s.charAt(ce - 1) <= ' ') ce--;
            if (ce > cs) out.name = extractFirstPipeLabel(s, cs, ce);
        } else if (inlineStart >= 0 && inlineStart < dataEnd) {
            out.name = extractFirstPipeLabel(s, inlineStart, dataEnd);
        }

        if ("Supergalactic".equals(frame)) {
            double[] g = supergalacticToGalactic(x, y, z);
            x = g[0]; y = g[1]; z = g[2];
        }
        out.x = (float) x;
        out.y = (float) y;
        out.z = (float) z;

        if ("galaxies".equals(catalogId)) {
            if (texMap != null && out.nExt > 6) {
                out.texFile = texMap.get((int) out.ext[6]);
            }
            if (out.nExt >= 16) {
                double maxA = 0;
                for (int k = 10; k < 16; k++) maxA = Math.max(maxA, Math.abs(out.ext[k]));
                if (maxA <= 1.2) {
                    double[] u = supergalacticToGalactic(out.ext[10], out.ext[11], out.ext[12]);
                    double[] v = supergalacticToGalactic(out.ext[13], out.ext[14], out.ext[15]);
                    out.hasOrient = true;
                    out.orient[0] = Math.round(u[0]*10000f)/10000f;
                    out.orient[1] = Math.round(u[1]*10000f)/10000f;
                    out.orient[2] = Math.round(u[2]*10000f)/10000f;
                    out.orient[3] = Math.round(v[0]*10000f)/10000f;
                    out.orient[4] = Math.round(v[1]*10000f)/10000f;
                    out.orient[5] = Math.round(v[2]*10000f)/10000f;
                }
            }
        }
        return true;
    }

    private static String extractFirstPipeLabel(String s, int start, int end) {
        int bar = s.indexOf('|', start);
        if (bar < 0 || bar >= end) {
            String single = s.substring(start, end);
            return ("-".equals(single) || "--".equals(single)) ? "" : single;
        }
        int segStart = start;
        while (segStart <= end) {
            int nextBar = s.indexOf('|', segStart);
            int segEnd = (nextBar < 0 || nextBar >= end) ? end : nextBar;
            int a = skipWs(s, segStart, segEnd);
            int b = segEnd;
            while (b > a && s.charAt(b - 1) <= ' ') b--;
            if (b > a) {
                String cand = s.substring(a, b);
                if (!"-".equals(cand) && !"--".equals(cand)) return cand;
            }
            if (nextBar < 0 || nextBar >= end) break;
            segStart = nextBar + 1;
        }
        return "";
    }

    private JSONObject buildPointJson(CatalogTable t, int i, String catalogId, double unitToPc, String fallbackName) throws Exception {
        JSONObject rec = new JSONObject();
        double x = t.xs[i], y = t.ys[i], z = t.zs[i];
        rec.put("x", x);
        rec.put("y", y);
        rec.put("z", z);
        String n = t.names[i];
        rec.put("name", (n != null && !n.isEmpty()) ? n : fallbackName);
        if (t.properNames != null && t.properNames[i] != null && !t.properNames[i].isEmpty()) {
            rec.put("properName", t.properNames[i]);
        }
        rec.put("catalogLabel", t.label);
        rec.put("catalogId", catalogId);
        rec.put("unit", t.unit);
        rec.put("frame", "Supergalactic".equals(t.frame) ? "Galactic" : t.frame);
        double rad = Math.sqrt(x*x + y*y + z*z);
        double pc = rad * unitToPc;
        rec.put("distancePc", pc);
        rec.put("distanceLy", pc * 3.26156);
        if ("Mpc".equals(t.unit)) rec.put("distanceMpc", rad);
        if (!"Galactocentric".equals(t.frame) && rad > 0) {
            double[] rd = galacticToEquatorial(x, y, z);
            rec.put("ra", Math.round(rd[0] * 10000.0) / 10000.0);
            rec.put("dec", Math.round(rd[1] * 10000.0) / 10000.0);
        }

        if ("stars".equals(catalogId)) {
            rec.put("colorIndex", t.extras0[i]);
            if (!Float.isNaN(t.extras1[i])) rec.put("luminosity", t.extras1[i]);
            if (!Float.isNaN(t.extras2[i])) rec.put("absoluteMagnitude", t.extras2[i]);
            rec.put("apparentMagnitude", t.extras3[i]);
        } else if ("exoplanets".equals(catalogId)) {
            rec.put("discoveryMethod", (int) t.extras0[i]);
            rec.put("discoveryYear", (int) t.extras1[i]);
            rec.put("planetCount", (int) t.extras2[i]);
        } else if ("galaxies".equals(catalogId)) {
            rec.put("proxMpc", t.extras0[i]);
            rec.put("diamKpc", t.extras1[i]);
            if (t.texFiles[i] != null) rec.put("textureFile", t.texFiles[i]);
            if (!Float.isNaN(t.orient6[i * 6])) {
                JSONArray ori = new JSONArray();
                for (int k = 0; k < 6; k++) ori.put(t.orient6[i * 6 + k]);
                rec.put("orientation", ori);
            }
        } else if ("milky-way".equals(catalogId)) {
            rec.put("red", t.extras0[i]);
            rec.put("green", t.extras1[i]);
            rec.put("blue", t.extras2[i]);
        }
        return rec;
    }

    private WebResourceResponse serveUniverse(Uri url) {
        String catalogId = url.getQueryParameter("catalog");
        if (catalogId == null || catalogId.isEmpty()) catalogId = "stars";
        String q = url.getQueryParameter("q");
        if (q == null) q = "";
        String needle = q.toLowerCase(Locale.ROOT);
        int offset = 0, limit = 20000;
        try {
            String offS = url.getQueryParameter("offset");
            if (offS != null) offset = Math.max(0, Integer.parseInt(offS));
            String limS = url.getQueryParameter("limit");
            if (limS != null) limit = Math.min(50000, Math.max(1, Integer.parseInt(limS)));
        } catch (NumberFormatException ignored) {}

        try {
            CatalogTable t = getOrLoadCatalog(catalogId);
            double unitToPc = "Mpc".equals(t.unit) ? 1_000_000.0 : ("kpc".equals(t.unit) ? 1000.0 : 1.0);
            int total;
            double maxRadius = 0.0;
            JSONArray points = new JSONArray();

            if (!needle.isEmpty()) {
                List<Integer> matched = new ArrayList<>();
                for (int i = 0; i < t.count; i++) {
                    String n = t.names[i] != null ? t.names[i].toLowerCase(Locale.ROOT) : "";
                    String pn = (t.properNames != null && t.properNames[i] != null) ? t.properNames[i].toLowerCase(Locale.ROOT) : "";
                    if (n.contains(needle) || pn.contains(needle)) {
                        matched.add(i);
                        double rad = Math.sqrt((double) t.xs[i]*t.xs[i] + (double) t.ys[i]*t.ys[i] + (double) t.zs[i]*t.zs[i]);
                        if (rad > maxRadius) maxRadius = rad;
                    }
                }
                total = matched.size();
                int end = Math.min(total, offset + limit);
                for (int m = offset; m < end; m++) {
                    int idx = matched.get(m);
                    String fb = t.label + " " + String.format(Locale.US, "%,d", m + 1);
                    points.put(buildPointJson(t, idx, catalogId, unitToPc, fb));
                }
            } else {
                total = t.count;
                maxRadius = t.maxRadius;
                int end = Math.min(total, offset + limit);
                for (int i = offset; i < end; i++) {
                    String fb = t.label + " " + String.format(Locale.US, "%,d", i + 1);
                    points.put(buildPointJson(t, i, catalogId, unitToPc, fb));
                }
            }

            JSONObject res = new JSONObject();
            res.put("catalog", catalogId);
            res.put("total", total);
            res.put("offset", offset);
            res.put("nextOffset", (offset + points.length() < total) ? (offset + points.length()) : JSONObject.NULL);
            res.put("maxRadius", maxRadius);
            res.put("points", points);
            res.put("units", "milky-way".equals(catalogId) ? "kiloparsecs (OpenSpace model coordinates)" : ("Mpc".equals(t.unit) ? "megaparsecs" : "parsecs"));
            res.put("frame", "Supergalactic".equals(t.frame) ? "Galactic (from Supergalactic)" : t.frame);
            res.put("source", "milky-way".equals(catalogId) ? "OpenSpace local 3D Milky Way OFF point model" : "OpenSpace Digital Universe local SPECK catalog");
            return jsonResp(200, "OK", res.toString().getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            return jsonError(400, e.getMessage() != null ? e.getMessage() : "Catalog error");
        }
    }

    private WebResourceResponse serveUniverseNames(Uri url) {
        String catalogId = url.getQueryParameter("catalog");
        if (catalogId == null || catalogId.isEmpty()) catalogId = "stars";
        String q = url.getQueryParameter("q");
        if (q == null) q = "";
        String needle = q.toLowerCase(Locale.ROOT);
        int limit = 2500;
        try {
            String limS = url.getQueryParameter("limit");
            if (limS != null) limit = Math.min(5000, Math.max(1, Integer.parseInt(limS)));
        } catch (NumberFormatException ignored) {}

        try {
            CatalogTable t = getOrLoadCatalog(catalogId);
            double unitToPc = "Mpc".equals(t.unit) ? 1_000_000.0 : ("kpc".equals(t.unit) ? 1000.0 : 1.0);
            Set<String> seen = new HashSet<>();
            List<NamedCandidate> list = new ArrayList<>();
            for (int i = 0; i < t.count; i++) {
                String rawName = t.names[i] != null ? t.names[i] : "";
                String proper = (t.properNames != null && t.properNames[i] != null) ? t.properNames[i] : "";
                String display = !proper.isEmpty() ? proper : rawName;
                if (display.isEmpty() || display.startsWith("Milky Way point ") || display.startsWith("Point ")
                    || display.startsWith("Catalog ") || display.startsWith("--")) continue;
                String dLow = display.toLowerCase(Locale.ROOT);
                if (!needle.isEmpty() && !dLow.contains(needle) && !rawName.toLowerCase(Locale.ROOT).contains(needle)) {
                    continue;
                }
                if (seen.add(dLow)) {
                    list.add(new NamedCandidate(i, display, !proper.isEmpty()));
                }
            }
            list.sort(Comparator.comparingInt((NamedCandidate a) -> a.hasProper ? 0 : 1)
                .thenComparing(a -> a.display.toLowerCase(Locale.ROOT)));

            JSONArray items = new JSONArray();
            int cap = Math.min(limit, list.size());
            for (int k = 0; k < cap; k++) {
                NamedCandidate nc = list.get(k);
                JSONObject rec = buildPointJson(t, nc.index, catalogId, unitToPc, nc.display);
                rec.put("displayName", nc.display);
                items.put(rec);
            }
            JSONObject out = new JSONObject();
            out.put("catalog", catalogId);
            out.put("totalNamed", list.size());
            out.put("items", items);
            return jsonResp(200, "OK", out.toString().getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            return jsonError(400, e.getMessage() != null ? e.getMessage() : "Universe names error");
        }
    }

    private static final class NamedCandidate {
        final int index;
        final String display;
        final boolean hasProper;
        NamedCandidate(int index, String display, boolean hasProper) {
            this.index = index;
            this.display = display;
            this.hasProper = hasProper;
        }
    }
}
