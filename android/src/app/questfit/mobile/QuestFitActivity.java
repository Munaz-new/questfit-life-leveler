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
    private ValueCallback<Uri[]> pendingFile;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        page = new WebView(this);
        page.setBackgroundColor(0xff0a101b);
        setContentView(page);
        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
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
                } else if (!(path.startsWith("/assets/") || path.startsWith("/gymmane/exercises/"))) {
                    return null;
                }
                String type = URLConnection.guessContentTypeFromName(path);
                if (path.endsWith(".js")) type = "application/javascript";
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

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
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
