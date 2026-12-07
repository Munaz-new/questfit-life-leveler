package app.questfit.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URLConnection;

public final class QuestFitActivity extends Activity {
    private static final String HOST = "questfit-life-leveler.vercel.app";
    private WebView page;
    private android.view.ContextThemeWrapper webTheme;

    private void applyAppearance(boolean light) {
        int theme = light ? android.R.style.Theme_Material_Light_NoActionBar : android.R.style.Theme_Material_NoActionBar;
        webTheme.setTheme(theme);
        android.view.View decor = getWindow().getDecorView();
        int mask = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (android.os.Build.VERSION.SDK_INT >= 26) mask |= android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        decor.setSystemUiVisibility(light ? decor.getSystemUiVisibility() | mask : decor.getSystemUiVisibility() & ~mask);
        int color = light ? 0xffffffff : 0xff10151c;
        getWindow().setStatusBarColor(color);
        getWindow().setNavigationBarColor(android.os.Build.VERSION.SDK_INT >= 26 ? color : 0xff10151c);
        page.setBackgroundColor(color);
    }

    private ValueCallback<Uri[]> pendingFile;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        webTheme = new android.view.ContextThemeWrapper(this, android.R.style.Theme_Material_NoActionBar);
        page = new WebView(webTheme);
        page.addJavascriptInterface(new Object() {
            @JavascriptInterface public void setLight(boolean light) { runOnUiThread(() -> applyAppearance(light)); }
        }, "QuestFitAppearance");
        page.setBackgroundColor(0xff0a101b);
        setContentView(page);
        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " QuestFitAndroid/1.18-rc1");
        settings.setDomStorageEnabled(true);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        page.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!"GET".equals(request.getMethod()) || !"https".equals(url.getScheme())) return null;
                if ("fonts.googleapis.com".equals(url.getHost()) && "/css2".equals(url.getPath())) {
                    return new WebResourceResponse("text/css", "UTF-8", new ByteArrayInputStream(new byte[0]));
                }
                if (!HOST.equals(url.getAuthority())) return null;
                String path = url.getEncodedPath();
                if (path == null || path.contains("..") || path.contains("%")) return null;
                if (request.isForMainFrame() && "/".equals(path) && url.getQuery() == null) {
                    path = "/launch.html";
                } else if (!(path.startsWith("/assets/") || path.startsWith("/gymmane/") || path.startsWith("/gym-client/"))) {
                    return null;
                }
                String type = URLConnection.guessContentTypeFromName(path);
                if (path.endsWith(".wasm")) type = "application/wasm";
                if (path.endsWith(".js") || path.endsWith(".mjs")) type = "application/javascript";
                if (path.endsWith(".css")) type = "text/css";
                if (path.endsWith(".svg")) type = "image/svg+xml";
                if (path.endsWith(".webp")) type = "image/webp";
                try {
                    return new WebResourceResponse(type, null, getAssets().open(path.substring(1)));
                } catch (IOException missing) {
                    return null;
                }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if ("questfit-export".equals(url.getScheme()) && request.isForMainFrame() && trustedPage()) {
                    String name = url.getQueryParameter("name");
                    if (name == null || !name.matches("QuestFit-(Mirror[.]json|photo[.](jpeg|png|webp|gif|avif))")) return true;
                    Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                    save.setType(name.endsWith("json") ? "application/json" : "image/" + name.substring(name.lastIndexOf('.') + 1));
                    save.putExtra(Intent.EXTRA_TITLE, name);
                    try { startActivityForResult(save, 2); }
                    catch (ActivityNotFoundException e) { finishExport("File picker unavailable"); }
                    return true;
                }
                if ("https".equals(url.getScheme()) && HOST.equals(url.getHost())) return false;
                if (request.isForMainFrame() && "https".equals(url.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                    catch (ActivityNotFoundException ignored) { }
                }
                return true;
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame() && !isFinishing()) {
                    new AlertDialog.Builder(QuestFitActivity.this)
                        .setTitle("QuestFit couldn’t load")
                        .setMessage("Check your internet connection and try again.")
                        .setPositiveButton("Retry", (dialog, which) -> page.reload())
                        .setNegativeButton("Close", (dialog, which) -> finish()).show();
                }
            }
        });
        page.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingFile != null) pendingFile.onReceiveValue(null);
                pendingFile = callback;
                try { startActivityForResult(params.createIntent(), 1); }
                catch (ActivityNotFoundException e) { pendingFile = null; callback.onReceiveValue(null); }
                return true;
            }
        });
        if (state == null || page.restoreState(state) == null) page.loadUrl("https://" + HOST + "/");
    }

    private boolean trustedPage() {
        String pageUrl = page.getUrl();
        return pageUrl != null && ("https://" + HOST).equals(Uri.parse(pageUrl).getScheme() + "://" + Uri.parse(pageUrl).getAuthority());
    }

    private void finishExport(String message) {
        if (trustedPage()) page.evaluateJavascript("window.questFitFinishExport?.()", null);
        if (message != null) android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_SHORT).show();
    }

    private void writeChunk(java.io.OutputStream out, int offset) {
        if (!trustedPage()) { try { out.close(); } catch (IOException ignored) {} return; }
        page.evaluateJavascript("window.questFitReadExport?.(" + offset + ")", value -> {
            try {
                Object result = new org.json.JSONTokener(value).nextValue();
                if (!(result instanceof String)) throw new IOException();
                byte[] bytes = android.util.Base64.decode((String) result, android.util.Base64.DEFAULT);
                if (bytes.length == 0) {
                    out.close();
                    finishExport("File saved");
                } else {
                    out.write(bytes);
                    writeChunk(out, offset + bytes.length);
                }
            } catch (Exception e) {
                try { out.close(); } catch (IOException ignored) {}
                finishExport("Could not finish saving the file");
            }
        });
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == 2) {
            if (result == RESULT_OK && data != null && data.getData() != null && trustedPage()) {
                try {
                    java.io.OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt");
                    if (out == null) throw new IOException();
                    writeChunk(out, 0);
                } catch (Exception e) { finishExport("Could not open destination"); }
            } else { finishExport(null); }
        }
        if (request == 1 && pendingFile != null) {
            pendingFile.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            pendingFile = null;
        }
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        page.saveState(state);
    }

    @Override public void onBackPressed() {
        if (page.canGoBack()) page.goBack();
        else super.onBackPressed();
    }
}
