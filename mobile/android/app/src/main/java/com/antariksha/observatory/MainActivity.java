package com.antariksha.observatory;

import android.os.Bundle;
import android.view.View;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {

    private AntarikshaAssetEngine assetEngine;
    private float safeTopDp = 28f;
    private float safeBottomDp = 16f;
    private float safeLeftDp = 0f;
    private float safeRightDp = 0f;

    private void applySafeAreaVars(WebView webView) {
        if (webView == null) return;
        String js = String.format(
            java.util.Locale.US,
            "(function(){var s=document.documentElement.style;"
            + "s.setProperty('--safe-top','%.1fpx');"
            + "s.setProperty('--safe-bottom','%.1fpx');"
            + "s.setProperty('--safe-left','%.1fpx');"
            + "s.setProperty('--safe-right','%.1fpx');"
            + "})();",
            safeTopDp, safeBottomDp, safeLeftDp, safeRightDp
        );
        webView.evaluateJavascript(js, null);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        assetEngine = new AntarikshaAssetEngine(getApplicationContext());
        if (this.bridge != null) {
            this.bridge.setWebViewClient(new BridgeWebViewClient(this.bridge) {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    WebResourceResponse custom = assetEngine.intercept(request);
                    if (custom != null) {
                        return custom;
                    }
                    return super.shouldInterceptRequest(view, request);
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    applySafeAreaVars(view);
                }
            });
            WebView webView = this.bridge.getWebView();
            if (webView != null) {
                WebSettings settings = webView.getSettings();
                settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
                settings.setDomStorageEnabled(true);
            }
        }

        View rootView = findViewById(android.R.id.content);
        if (rootView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                float density = Math.max(1f, getResources().getDisplayMetrics().density);
                safeTopDp = bars.top / density;
                safeBottomDp = bars.bottom / density;
                safeLeftDp = bars.left / density;
                safeRightDp = bars.right / density;
                if (bridge != null) {
                    applySafeAreaVars(bridge.getWebView());
                }
                return windowInsets;
            });
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = bridge != null ? bridge.getWebView() : null;
                if (webView != null) {
                    webView.evaluateJavascript(
                        "(function(){return Boolean(window.__antarikshaHandleBack && window.__antarikshaHandleBack());})()",
                        result -> {
                            if (!"true".equals(result)) {
                                setEnabled(false);
                                getOnBackPressedDispatcher().onBackPressed();
                                setEnabled(true);
                            }
                        }
                    );
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });
    }
}
