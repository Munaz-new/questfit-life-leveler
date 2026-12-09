package app.questfit.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.webkit.*;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URLConnection;

public final class QuestFitActivity extends Activity {
    private static final String HOST = "questfit-life-leveler.vercel.app";
    private static final String BACKUP_PREFS = "questfit_backup_destination";
    private WebView page;
    private android.view.ContextThemeWrapper webTheme;
    private Uri pendingBackupUri;
    private String pendingBackupScope;
    private boolean updatingBackup;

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
            @JavascriptInterface public void setLight(boolean light) { if (trustedPage()) runOnUiThread(() -> applyAppearance(light)); }
        }, "QuestFitAppearance");
        page.setBackgroundColor(0xff0a101b);
        setContentView(page);
        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " QuestFitAndroid/1.29");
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
                if ("questfit-backup".equals(url.getScheme()) && request.isForMainFrame() && trustedPage()) {
                    String action = url.getHost();
                    String scope = url.getQueryParameter("scope");
                    if ("status".equals(action)) sendBackupStatus();
                    else if ("connect".equals(action) && validScope(scope)) {
                        pendingBackupScope = scope;
                        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                        save.setType("application/octet-stream");
                        save.putExtra(Intent.EXTRA_TITLE, "QuestFit-Backup.qfit");
                        save.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                        try { startActivityForResult(save, 3); }
                        catch (ActivityNotFoundException e) { pendingBackupScope = null; finishExport("File picker unavailable", false); }
                    } else if ("update".equals(action) && validScope(scope)) updateBackup(scope);
                    else if ("auto".equals(action) && validScope(scope)) {
                        if (scope.equals(backupPrefs().getString("scope", "")) && hasBackupPermission())
                            backupPrefs().edit().putBoolean("auto", "1".equals(url.getQueryParameter("enabled"))).apply();
                        sendBackupStatus();
                    } else if ("disconnect".equals(action) && validScope(scope)) disconnectBackup(scope);
                    return true;
                }
                if ("questfit-export".equals(url.getScheme()) && request.isForMainFrame() && trustedPage()) {
                    String name = url.getQueryParameter("name");
                    if (name == null || !name.matches("QuestFit-(Mirror[.]json|Backup[.]qfit|Backup-[0-9]{4}-[0-9]{2}-[0-9]{2}[.]json|photo[.](jpeg|png|webp|gif|avif))")) return true;
                    Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                    save.setType(name.endsWith("json") ? "application/json" : name.endsWith("qfit") ? "application/octet-stream" : "image/" + name.substring(name.lastIndexOf('.') + 1));
                    save.putExtra(Intent.EXTRA_TITLE, name);
                    try { startActivityForResult(save, 2); }
                    catch (ActivityNotFoundException e) { finishExport("File picker unavailable", false); }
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
                if (!trustedPage()) { callback.onReceiveValue(null); return true; }
                if (pendingFile != null) pendingFile.onReceiveValue(null);
                pendingFile = callback;
                boolean backupImport = false;
                String[] acceptTypes = params.getAcceptTypes();
                if (acceptTypes != null) for (String type : acceptTypes) if (type != null && (type.contains("json") || type.contains("qfit"))) backupImport = true;
                Intent chooser = backupImport
                    ? new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    : params.createIntent();
                if (backupImport) chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try { startActivityForResult(chooser, 1); }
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

    private boolean validScope(String scope) {
        return scope != null && scope.matches("guest|[a-zA-Z0-9_-]{8,128}");
    }

    private android.content.SharedPreferences backupPrefs() {
        return getSharedPreferences(BACKUP_PREFS, MODE_PRIVATE);
    }

    private Uri backupUri() {
        String value = backupPrefs().getString("uri", null);
        return value == null ? null : Uri.parse(value);
    }

    private boolean hasBackupPermission() {
        Uri uri = backupUri();
        if (uri == null) return false;
        for (android.content.UriPermission grant : getContentResolver().getPersistedUriPermissions())
            if (uri.equals(grant.getUri()) && grant.isWritePermission()) return true;
        return false;
    }

    private void releaseBackupPermission(Uri uri) {
        if (uri == null) return;
        for (android.content.UriPermission grant : getContentResolver().getPersistedUriPermissions()) {
            if (!uri.equals(grant.getUri())) continue;
            int flags = (grant.isReadPermission() ? Intent.FLAG_GRANT_READ_URI_PERMISSION : 0) |
                (grant.isWritePermission() ? Intent.FLAG_GRANT_WRITE_URI_PERMISSION : 0);
            if (flags != 0) try { getContentResolver().releasePersistableUriPermission(uri, flags); }
            catch (SecurityException ignored) { }
        }
    }

    private String backupName(Uri uri) {
        if (uri == null) return "";
        try (android.database.Cursor cursor = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && cursor.getString(0) != null) return cursor.getString(0);
        } catch (Exception ignored) { }
        return "Selected document";
    }

    private void sendBackupStatus() {
        if (!trustedPage()) return;
        android.content.SharedPreferences prefs = backupPrefs();
        boolean connected = hasBackupPermission();
        org.json.JSONObject result = new org.json.JSONObject();
        try {
            result.put("connected", connected);
            result.put("auto", connected && prefs.getBoolean("auto", false));
            result.put("scope", prefs.getString("scope", ""));
            result.put("name", connected ? prefs.getString("name", "Selected document") : "");
            result.put("lastWritten", prefs.getString("lastWritten", ""));
            result.put("status", connected ? prefs.getString("status", "Ready to write") :
                backupUri() == null ? "No backup destination selected" : "Destination permission unavailable; choose it again");
        } catch (org.json.JSONException ignored) { return; }
        page.evaluateJavascript("window.questFitBackupStatus?.(" + result.toString() + ")", null);
    }

    private void disconnectBackup(String scope) {
        if (!scope.equals(backupPrefs().getString("scope", ""))) { sendBackupStatus(); return; }
        Uri uri = backupUri();
        releaseBackupPermission(uri);
        backupPrefs().edit().clear().apply();
        sendBackupStatus();
    }

    private void updateBackup(String scope) {
        if (!scope.equals(backupPrefs().getString("scope", "")) || !hasBackupPermission()) {
            finishExport("Choose a backup destination again", false);
            return;
        }
        updatingBackup = true;
        try {
            java.io.OutputStream out = getContentResolver().openOutputStream(backupUri(), "wt");
            if (out == null) throw new IOException();
            writeChunk(out, 0);
        } catch (Exception e) { finishExport("Could not write to backup destination", false); }
    }

    private void finishExport(String message, boolean saved) {
        if (pendingBackupUri != null || updatingBackup) {
            android.content.SharedPreferences.Editor edit = backupPrefs().edit();
            if (saved) {
                if (pendingBackupUri != null) {
                    Uri old = backupUri();
                    if (old != null && !old.equals(pendingBackupUri)) releaseBackupPermission(old);
                    edit.putString("uri", pendingBackupUri.toString()).putString("scope", pendingBackupScope)
                        .putString("name", backupName(pendingBackupUri)).putBoolean("auto", false);
                }
                edit.putString("lastWritten", new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", java.util.Locale.US).format(new java.util.Date()));
                edit.putString("status", "File write completed; cloud synchronization unconfirmed");
            } else edit.putString("status", "File write failed or was cancelled");
            edit.apply();
            pendingBackupUri = null;
            pendingBackupScope = null;
            updatingBackup = false;
        }
        if (trustedPage()) page.evaluateJavascript("window.questFitFinishExport?.(" + saved + ")", null);
        if (message != null) android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_SHORT).show();
    }

    private void writeChunk(java.io.OutputStream out, int offset) {
        if (!trustedPage()) {
            try { out.close(); } catch (IOException ignored) { }
            finishExport(null, false);
            return;
        }
        page.evaluateJavascript("window.questFitReadExport?.(" + offset + ")", value -> {
            try {
                Object result = new org.json.JSONTokener(value).nextValue();
                if (!(result instanceof String)) throw new IOException();
                byte[] bytes = android.util.Base64.decode((String) result, android.util.Base64.DEFAULT);
                if (bytes.length == 0) {
                    out.close();
                    finishExport("File saved", true);
                } else {
                    out.write(bytes);
                    writeChunk(out, offset + bytes.length);
                }
            } catch (Exception e) {
                try { out.close(); } catch (IOException ignored) {}
                finishExport("Could not finish saving the file", false);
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
                } catch (Exception e) { finishExport("Could not open destination", false); }
            } else { finishExport(null, false); }
        }
        if (request == 3) {
            if (result == RESULT_OK && data != null && data.getData() != null && trustedPage()) {
                Uri uri = data.getData();
                try {
                    int flags = data.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    if ((flags & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) == 0) throw new SecurityException("Write access not granted");
                    getContentResolver().takePersistableUriPermission(uri, flags);
                    pendingBackupUri = uri;
                    java.io.OutputStream out = getContentResolver().openOutputStream(uri, "wt");
                    if (out == null) throw new IOException();
                    writeChunk(out, 0);
                } catch (Exception e) {
                    if (!uri.equals(backupUri())) releaseBackupPermission(uri);
                    pendingBackupUri = null;
                    pendingBackupScope = null;
                    finishExport("This provider cannot keep write access; use manual backup", false);
                }
            } else {
                pendingBackupScope = null;
                finishExport(null, false);
            }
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
