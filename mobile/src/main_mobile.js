import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { installOfflineAtlasApi } from "./bridge/api_shim.js";

// Install offline fetch handlers BEFORE loading app.js (which triggers init() on import)
installOfflineAtlasApi();

await import("./app.js");

function setupMobileObservatoryEnhancements() {
  const gpsBtn = document.getElementById("useDeviceGpsBtn");
  if (gpsBtn) {
    gpsBtn.hidden = false;
    gpsBtn.addEventListener("click", async () => {
      const origLabel = gpsBtn.textContent;
      gpsBtn.disabled = true;
      gpsBtn.textContent = "Locating…";
      try {
        let lat;
        let lon;
        if (Capacitor.isNativePlatform()) {
          await Geolocation.requestPermissions();
          const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000 });
          lat = pos.coords.latitude;
          lon = pos.coords.longitude;
        } else if (navigator.geolocation) {
          const pos = await new Promise((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 })
          );
          lat = pos.coords.latitude;
          lon = pos.coords.longitude;
        } else {
          throw new Error("GPS unavailable");
        }
        const latInput = document.getElementById("observerLat");
        const lonInput = document.getElementById("observerLon");
        const preset = document.getElementById("observerPreset");
        if (latInput && lonInput) {
          latInput.value = Number(lat).toFixed(4);
          lonInput.value = Number(lon).toFixed(4);
          if (preset) preset.value = "custom";
          latInput.dispatchEvent(new Event("change"));
        }
      } catch (err) {
        const note = document.getElementById("observerNote");
        if (note) note.textContent = `Device GPS unavailable (${err?.message || "permission denied"}).`;
      } finally {
        gpsBtn.disabled = false;
        gpsBtn.textContent = origLabel;
      }
    });
  }

  // Register Android physical/gesture back handler cleanly via native bridge if available
  window.__antarikshaHandleBack = () => {
    for (const dlgId of ["dataLibrary", "aboutDialog"]) {
      const dlg = document.getElementById(dlgId);
      if (dlg?.open) {
        dlg.close();
        return true;
      }
    }
    const openWindows = [...document.querySelectorAll(".hud-window:not(.is-collapsed)")];
    if (openWindows.length) {
      document.getElementById("hudCollapseAll")?.click();
      return true;
    }
    return false;
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", setupMobileObservatoryEnhancements);
} else {
  setupMobileObservatoryEnhancements();
}
