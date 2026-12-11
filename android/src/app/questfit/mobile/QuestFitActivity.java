package app.questfit.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.*;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.IOException;
import java.net.URLConnection;

public final class QuestFitActivity extends Activity {
    private static final String HOST = "questfit-life-leveler.vercel.app";
    private static final String BACKUP_PREFS = "questfit_backup_destination";
    private static final String AUTH_CALLBACK = "app.questfit.mobile://auth/callback";
    private WebView page;
    private android.view.ContextThemeWrapper webTheme;
    private Uri pendingBackupUri;
    private String pendingBackupScope;
    private boolean updatingBackup;
    private boolean pendingManualExport;
    private boolean privateBackupExport;
    private String transferId;
    private int transferSize;
    private static final java.util.concurrent.ExecutorService FILE_WRITES =
        java.util.concurrent.Executors.newSingleThreadExecutor();
    static final int MAX_BACKUP_BYTES = 32 * 1024 * 1024;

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
    private static final int REQUEST_CAMERA_PERMISSION = 4;
    private PermissionRequest pendingCameraPermission;

    private TextToSpeech nativeTts;
    private boolean nativeTtsInitStarted;
    private boolean nativeTtsReady;
    private boolean nativeTtsOfflineReady;
    private String nativeTtsVoiceName = "";
    private String nativeTtsReason = "Preparing offline device voice...";
    private AudioManager audioManager;
    private AudioFocusRequest speechFocusRequest;
    private final AudioManager.OnAudioFocusChangeListener speechFocusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            stopNativeSpeech();
        }
    };

    private static String jsonEscape(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ").replace("\r", " ");
    }

    private void ensureNativeTts() {
        if (nativeTtsInitStarted || isFinishing() || isDestroyed()) return;
        nativeTtsInitStarted = true;
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        nativeTts = new TextToSpeech(getApplicationContext(), status -> runOnUiThread(() -> {
            if (isFinishing() || isDestroyed() || nativeTts == null) return;
            if (status != TextToSpeech.SUCCESS) {
                nativeTtsReady = false;
                nativeTtsOfflineReady = false;
                nativeTtsReason = "Offline speech engine is unavailable on this device.";
                return;
            }
            nativeTtsReady = true;
            Voice pickedOffline = null;
            boolean sawAnyVoice = false;
            try {
                java.util.Set<Voice> voices = nativeTts.getVoices();
                if (voices != null && !voices.isEmpty()) {
                    sawAnyVoice = true;
                    java.util.Locale def = java.util.Locale.getDefault();
                    for (Voice v : voices) {
                        if (v == null || v.isNetworkConnectionRequired()) continue;
                        if (pickedOffline == null) pickedOffline = v;
                        java.util.Locale vl = v.getLocale();
                        if (vl != null && vl.getLanguage().equalsIgnoreCase(def.getLanguage())) {
                            pickedOffline = v;
                            if (vl.getCountry().equalsIgnoreCase(def.getCountry())) break;
                        }
                    }
                }
            } catch (Throwable ignored) {}

            if (pickedOffline != null) {
                try { nativeTts.setVoice(pickedOffline); } catch (Throwable ignored) {}
                nativeTtsOfflineReady = true;
                nativeTtsVoiceName = pickedOffline.getName() != null ? pickedOffline.getName() : "Android offline voice";
                nativeTtsReason = "Android offline Text-to-Speech ready.";
            } else if (!sawAnyVoice) {
                int res = nativeTts.setLanguage(java.util.Locale.getDefault());
                if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                    res = nativeTts.setLanguage(java.util.Locale.US);
                }
                nativeTtsOfflineReady = res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED;
                nativeTtsVoiceName = nativeTtsOfflineReady ? "Android default offline voice" : "";
                nativeTtsReason = nativeTtsOfflineReady
                    ? "Android offline Text-to-Speech ready."
                    : "Install an offline English TTS voice in Android Settings to use voice coaching.";
            } else {
                // Device returned only network-dependent voices; do not silently speak over network.
                nativeTtsOfflineReady = false;
                nativeTtsVoiceName = "";
                nativeTtsReason = "Only network voices are listed. Install an offline voice in Android TTS settings.";
            }

            nativeTts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String utteranceId) {}
                @Override public void onDone(String utteranceId) { finishSpeechUtterance(utteranceId); }
                @Override public void onError(String utteranceId) { finishSpeechUtterance(utteranceId); }
                @Override public void onStop(String utteranceId, boolean interrupted) { finishSpeechUtterance(utteranceId); }
            });
        }));
    }

    private void finishSpeechUtterance(String utteranceId) {
        runOnUiThread(() -> {
            abandonSpeechAudioFocus();
            if (page != null && !isFinishing() && !isDestroyed() && trustedPage()) {
                String safeId = utteranceId == null ? "" : utteranceId.replaceAll("[^A-Za-z0-9._-]", "");
                page.evaluateJavascript("window.dispatchEvent(new CustomEvent('questfit-speech-done',{detail:{id:'" + safeId + "'}}))", null);
            }
        });
    }

    private void requestSpeechAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                if (speechFocusRequest == null) {
                    AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ASSISTANT)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build();
                    speechFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                        .setAudioAttributes(attrs)
                        .setOnAudioFocusChangeListener(speechFocusListener)
                        .build();
                }
                audioManager.requestAudioFocus(speechFocusRequest);
            } else {
                audioManager.requestAudioFocus(speechFocusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
            }
        } catch (Throwable ignored) {}
    }

    private void abandonSpeechAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= 26 && speechFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(speechFocusRequest);
            } else {
                audioManager.abandonAudioFocus(speechFocusListener);
            }
        } catch (Throwable ignored) {}
    }

    private void stopNativeSpeech() {
        if (nativeTts != null) {
            try { nativeTts.stop(); } catch (Throwable ignored) {}
        }
        abandonSpeechAudioFocus();
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        webTheme = new android.view.ContextThemeWrapper(this, android.R.style.Theme_Material_NoActionBar);
        page = new WebView(webTheme);
        page.addJavascriptInterface(new Object() {
            @JavascriptInterface public void setLight(boolean light) {
                // JavaScript interfaces run off the UI thread, including the origin check.
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed() && trustedPage()) applyAppearance(light);
                });
            }
        }, "QuestFitAppearance");
        page.addJavascriptInterface(new Object() {
            @JavascriptInterface public String getStatusJson() {
                final String[] result = new String[]{
                    "{\"available\":false,\"voiceName\":\"\",\"reason\":\"Initializing offline voice...\"}"
                };
                final java.util.concurrent.CountDownLatch latch = new java.util.concurrent.CountDownLatch(1);
                runOnUiThread(() -> {
                    try {
                        if (!isFinishing() && !isDestroyed() && trustedPage()) {
                            ensureNativeTts();
                            boolean avail = nativeTtsReady && nativeTtsOfflineReady;
                            result[0] = "{\"available\":" + avail
                                + ",\"voiceName\":\"" + jsonEscape(nativeTtsVoiceName)
                                + "\",\"reason\":\"" + jsonEscape(nativeTtsReason) + "\"}";
                        } else {
                            result[0] = "{\"available\":false,\"voiceName\":\"\",\"reason\":\"Untrusted page.\"}";
                        }
                    } finally {
                        latch.countDown();
                    }
                });
                try { latch.await(300, java.util.concurrent.TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) {}
                return result[0];
            }

            @JavascriptInterface public void speak(String text, float rate, float volume, String utteranceId) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || !trustedPage()) return;
                    ensureNativeTts();
                    if (!nativeTtsReady || !nativeTtsOfflineReady || nativeTts == null || text == null || text.trim().isEmpty()) {
                        finishSpeechUtterance(utteranceId);
                        return;
                    }
                    String trimmed = text.length() > 280 ? text.substring(0, 280) : text;
                    float safeRate = Math.max(0.75f, Math.min(1.35f, rate));
                    float safeVol = Math.max(0.1f, Math.min(1.0f, volume));
                    Bundle params = new Bundle();
                    params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, safeVol);
                    requestSpeechAudioFocus();
                    nativeTts.setSpeechRate(safeRate);
                    nativeTts.speak(trimmed, TextToSpeech.QUEUE_FLUSH, params, utteranceId == null ? "qf-tts" : utteranceId);
                });
            }

            @JavascriptInterface public void stop() {
                runOnUiThread(() -> {
                    if (!isDestroyed() && trustedPage()) stopNativeSpeech();
                });
            }
        }, "QuestFitSpeech");
        page.setBackgroundColor(0xff0a101b);
        setContentView(page);
        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " QuestFitAndroid/1.41");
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
                if (request.isForMainFrame() && packagedRoute(path)) {
                    if ("/".equals(path)) path = "/launch.html";
                    else if ("/auth".equals(path) || "/auth/".equals(path)) path = "/auth.html";
                    else path = "/app.html";
                } else if (!(path.startsWith("/assets/") || path.startsWith("/gymmane/") || path.startsWith("/gym-client/") ||
                    path.startsWith("/vision/") || path.startsWith("/fonts/") || path.equals("/manifest.webmanifest") ||
                    path.equals("/icon-192.png") || path.equals("/icon-512.png"))) {
                    return null;
                }
                String type = URLConnection.guessContentTypeFromName(path);
                if (path.endsWith(".wasm")) type = "application/wasm";
                if (path.endsWith(".task")) type = "application/octet-stream";
                if (path.endsWith(".woff2")) type = "font/woff2";
                if (path.endsWith(".woff")) type = "font/woff";
                if (path.endsWith(".js") || path.endsWith(".mjs")) type = "application/javascript";
                if (path.endsWith(".css")) type = "text/css";
                if (path.endsWith(".svg")) type = "image/svg+xml";
                if (path.endsWith(".md") || path.endsWith(".txt")) type = "text/plain";
                if (path.endsWith(".webmanifest")) type = "application/manifest+json";
                if (path.endsWith(".webp")) type = "image/webp";
                try {
                    return new WebResourceResponse(type, null, getAssets().open(path.substring(1)));
                } catch (IOException missing) {
                    if (request.isForMainFrame() && packagedRoute(url.getEncodedPath()))
                        return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing app shell", null,
                            new ByteArrayInputStream(new byte[0]));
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
                        if (!beginTransfer(url)) return true;
                        pendingBackupScope = scope;
                        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                        save.setType("application/octet-stream");
                        save.putExtra(Intent.EXTRA_TITLE, "QuestFit-Backup.qfit");
                        save.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                        try { startActivityForResult(save, 3); }
                        catch (ActivityNotFoundException e) { pendingBackupScope = null; finishExport("File picker unavailable", false); }
                    } else if ("update".equals(action) && validScope(scope)) { if (beginTransfer(url)) updateBackup(scope); }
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
                    if (!beginTransfer(url)) return true;
                    privateBackupExport = name.endsWith(".qfit");
                    save.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    pendingManualExport = true;
                    try { startActivityForResult(save, 2); }
                    catch (ActivityNotFoundException e) { pendingManualExport = false; finishExport("File picker unavailable", false); }
                    return true;
                }
                if ("https".equals(url.getScheme()) && HOST.equals(url.getAuthority()) &&
                    (!request.isForMainFrame() || packagedRoute(url.getEncodedPath()))) return false;
                if (request.isForMainFrame() && "https".equals(url.getScheme())) {
                    try {
                        if (trustedPage() && "/auth/v1/authorize".equals(url.getPath()) &&
                            "google".equals(url.getQueryParameter("provider")) &&
                            AUTH_CALLBACK.equals(url.getQueryParameter("redirect_to")) &&
                            url.getQueryParameter("code_challenge") != null)
                            getPreferences(MODE_PRIVATE).edit().putLong("authStarted", System.currentTimeMillis()).apply();
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    }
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
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || !trustedPage()) {
                        request.deny();
                        return;
                    }
                    Uri origin = request.getOrigin();
                    if (origin == null || !"https".equals(origin.getScheme()) || !HOST.equals(origin.getAuthority())) {
                        request.deny();
                        return;
                    }
                    boolean wantsVideo = false;
                    for (String resource : request.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                            wantsVideo = true;
                            break;
                        }
                    }
                    // Grant only video capture on trusted QuestFit pages; never request or grant microphone audio.
                    if (!wantsVideo) {
                        request.deny();
                        return;
                    }
                    if (checkSelfPermission(android.Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    } else {
                        if (pendingCameraPermission != null) pendingCameraPermission.deny();
                        pendingCameraPermission = request;
                        requestPermissions(new String[]{android.Manifest.permission.CAMERA}, REQUEST_CAMERA_PERMISSION);
                    }
                });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingCameraPermission == request) pendingCameraPermission = null;
            }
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
        if (!receiveSignIn(getIntent()) && (state == null || page.restoreState(state) == null)) page.loadUrl("https://" + HOST + "/");
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receiveSignIn(intent);
    }

    private boolean receiveSignIn(Intent intent) {
        Uri uri = intent == null ? null : intent.getData();
        if (uri == null || !Intent.ACTION_VIEW.equals(intent.getAction()) || !uri.isHierarchical() ||
            !"app.questfit.mobile".equals(uri.getScheme()) || !"auth".equals(uri.getEncodedAuthority()) ||
            !"/callback".equals(uri.getEncodedPath()) || uri.getFragment() != null) return false;
        long age = System.currentTimeMillis() - getPreferences(MODE_PRIVATE).getLong("authStarted", 0);
        if (age < 0 || age > 15 * 60 * 1000) return false;
        String code = uri.getQueryParameter("code");
        boolean failed = uri.getQueryParameter("error") != null;
        if (!failed && (code == null || !code.matches("[A-Za-z0-9._~-]{1,512}"))) return false;
        getPreferences(MODE_PRIVATE).edit().remove("authStarted").apply();
        // The SDK exchanges the code with the verifier in the initiating WebView.
        Uri.Builder target = Uri.parse("https://" + HOST + "/auth").buildUpon();
        if (failed) target.appendQueryParameter("signin", "failed");
        else target.appendQueryParameter("code", code);
        page.loadUrl(target.build().toString());
        return true;
    }

    private static boolean packagedRoute(String path) {
        return path != null && ("/".equals(path) || path.matches("/(auth|home|profile|backup|ai-training|onboarding|progress(-mirror)?|daily-coaching|body|nutrition|journal|history|quests|gym-studio|hunter-(workout|boss)(/.*)?|workout(/(play|tools|summary|routines))?|exercises(/[a-zA-Z0-9_-]+)?)/?"));
    }

    private boolean trustedPage() {
        String current = page.getUrl();
        if (current == null) return false;
        Uri url = Uri.parse(current);
        return "https".equals(url.getScheme()) && HOST.equals(url.getAuthority()) && packagedRoute(url.getEncodedPath());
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
            if (uri.equals(grant.getUri()) && grant.isWritePermission() && grant.isReadPermission()) return true;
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
        prepareExport(backupUri(), true);
    }

    private boolean beginTransfer(Uri command) {
        String id = command.getQueryParameter("transfer");
        if (id == null || !id.matches("[a-f0-9-]{36}")) return false;
        if (transferId != null) {
            reportExport(id, false, "Another file operation is still open. Finish it and try again.");
            return false;
        }
        try { transferSize = Integer.parseInt(command.getQueryParameter("size")); }
        catch (NumberFormatException e) { reportExport(id, false, "Invalid file size."); return false; }
        if (transferSize <= 0) { reportExport(id, false, "The export is empty."); return false; }
        transferId = id;
        return true;
    }

    private void reportExport(String id, boolean saved, String message) {
        if (trustedPage()) page.evaluateJavascript("window.questFitFinishExport?.(" + saved + "," +
            org.json.JSONObject.quote(message) + "," + org.json.JSONObject.quote(id) + ")", null);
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
            } else {
                edit.putString("status", message == null ? "File write cancelled" : message);
                if (pendingBackupUri != null && !pendingBackupUri.equals(backupUri())) releaseBackupPermission(pendingBackupUri);
            }
            edit.apply();
            pendingBackupUri = null;
            pendingBackupScope = null;
            updatingBackup = false;
        }
        reportExport(transferId, saved, message == null ? "Export cancelled." : message);
        transferId = null;
    }

    // Gather the entire WebView payload before opening a user's document for truncation.
    // Unlink the temporary file while its descriptors are open, including on process death.
    private void prepareExport(Uri target, boolean backup) {
        if (target == null || !"content".equals(target.getScheme())) {
            finishExport("Choose a document from the Android file picker", false);
            return;
        }
        try {
            File file = File.createTempFile("export-", ".tmp", getCacheDir());
            FileOutputStream out = new FileOutputStream(file);
            FileInputStream in;
            try { in = new FileInputStream(file); }
            catch (IOException e) { out.close(); throw e; }
            finally { file.delete(); }
            readChunk(target, backup, in, out, 0);
        } catch (IOException e) { finishExport("Insufficient device storage to prepare the export", false); }
    }

    private void readChunk(Uri target, boolean backup, FileInputStream in, FileOutputStream out, int offset) {
        page.evaluateJavascript(trustedPage() ? "window.questFitReadExport?.(" + offset + "," + org.json.JSONObject.quote(transferId) + ")" : "null", value -> {
            try {
                Object result = new org.json.JSONTokener(value).nextValue();
                if (!(result instanceof String) || !trustedPage()) throw new IOException();
                byte[] bytes = android.util.Base64.decode((String) result, android.util.Base64.DEFAULT);
                if (bytes.length > 32768 || (long) offset + bytes.length > transferSize || (backup && (long) offset + bytes.length > MAX_BACKUP_BYTES)) throw new IOException();
                if (bytes.length > 0) {
                    out.write(bytes);
                    readChunk(target, backup, in, out, offset + bytes.length);
                    return;
                }
                if (offset != transferSize) throw new IOException();
                out.close();
                final boolean replaceExisting = updatingBackup || (backup && target.equals(backupUri()));
                FILE_WRITES.execute(() -> {
                    String failure = null;
                    try (InputStream staged = in) { writeDocument(target, staged, replaceExisting); }
                    catch (IOException e) { failure = e.getMessage() != null ? e.getMessage() : "File write failed. Check the document provider."; }
                    catch (RuntimeException e) { failure = "Check the document permission and try again."; }
                    final String message = failure;
                    runOnUiThread(() -> { if (!isDestroyed()) finishExport(message == null ? "File saved" : message, message == null); });
                });
            } catch (Exception e) {
                try { out.close(); } catch (IOException ignored) {}
                try { in.close(); } catch (IOException ignored) {}
                finishExport("Could not prepare the complete export. The destination was untouched.", false);
            }
        });
    }

    private void writeDocument(Uri target, InputStream input, boolean replaceExisting) throws IOException {
        BackupDocumentWriter.Document document = new BackupDocumentWriter.Document() {
            public InputStream openInput() throws IOException { return getContentResolver().openInputStream(target); }
            public OutputStream openOutput() throws IOException { return getContentResolver().openOutputStream(target, "wt"); }
        };
        if (replaceExisting) {
            String name = java.util.UUID.nameUUIDFromBytes(target.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
            BackupDocumentWriter.replace(document, input, new File(getNoBackupFilesDir(), name + ".qfit"));
        } else BackupDocumentWriter.writeToProvider(document, input);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        // A recreated Activity has no original JS payload. Leave the selected file intact.
        if (request == 2 && pendingManualExport) {
            pendingManualExport = false;
            if (result == RESULT_OK && data != null && data.getData() != null && trustedPage()) {
                prepareExport(data.getData(), privateBackupExport);
            } else { finishExport(null, false); }
        }
        if (request == 3 && validScope(pendingBackupScope)) {
            if (result == RESULT_OK && data != null && data.getData() != null && trustedPage()) {
                Uri uri = data.getData();
                try {
                    int flags = data.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    if (flags != (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION))
                        throw new SecurityException("Read and write access required for safe updates");
                    getContentResolver().takePersistableUriPermission(uri, flags);
                    pendingBackupUri = uri;
                    prepareExport(uri, true);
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

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_CAMERA_PERMISSION && pendingCameraPermission != null) {
            PermissionRequest req = pendingCameraPermission;
            pendingCameraPermission = null;
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted && !isFinishing() && !isDestroyed() && trustedPage()) {
                req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else {
                req.deny();
            }
        }
    }

    @Override protected void onPause() {
        super.onPause();
        stopNativeSpeech();
        if (pendingCameraPermission != null) {
            pendingCameraPermission.deny();
            pendingCameraPermission = null;
        }
        if (page != null && trustedPage()) {
            page.evaluateJavascript("window.dispatchEvent(new Event('questfit-app-background'))", null);
        }
    }

    @Override protected void onDestroy() {
        stopNativeSpeech();
        if (nativeTts != null) {
            try { nativeTts.shutdown(); } catch (Throwable ignored) {}
            nativeTts = null;
        }
        if (pendingCameraPermission != null) {
            pendingCameraPermission.deny();
            pendingCameraPermission = null;
        }
        super.onDestroy();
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

// Kept in this compilation unit for the standalone Android build.
final class BackupDocumentWriter {
    interface Document {
        InputStream openInput() throws IOException;
        OutputStream openOutput() throws IOException;
    }

    private static void copy(InputStream input, OutputStream output, long limit) throws IOException {
        byte[] buffer = new byte[32768];
        long total = 0;
        int n;
        while ((n = input.read(buffer)) != -1) {
            total += n;
            if (total > limit) throw new IOException("Select a new backup file. The existing file exceeds 32 MB.");
            output.write(buffer, 0, n);
        }
    }

    static void writeToProvider(Document target, InputStream input) throws IOException {
        try (OutputStream out = target.openOutput()) {
            if (out == null) throw new IOException("The document provider is unavailable.");
            copy(input, out, Long.MAX_VALUE);
        }
    }

    private static void restorePrevious(Document target, File previous) throws IOException {
        try (FileInputStream input = new FileInputStream(previous)) { writeToProvider(target, input); }
        if (!previous.delete()) throw new IOException("Could not finish file recovery on this device.");
    }

    static void replace(Document target, InputStream input, File previous) throws IOException {
        // SAF does not guarantee atomic replacement. A retry recovers an
        // interrupted write before accepting another replacement.
        if (previous.exists()) {
            restorePrevious(target, previous);
            throw new IOException("Previous file recovered after an interrupted write. Retry to save the new backup.");
        }
        File temp = new File(previous.getParentFile(), previous.getName() + ".partial");
        try {
            try (InputStream old = target.openInput();
                 FileOutputStream saved = new FileOutputStream(temp)) {
                if (old == null) throw new IOException("The provider could not read the existing document. Choose a new file.");
                copy(old, saved, QuestFitActivity.MAX_BACKUP_BYTES);
                saved.getFD().sync();
            }
            if (temp.length() > 0 && !temp.renameTo(previous)) throw new IOException("Could not protect the existing backup.");
        } finally { temp.delete(); }
        try { writeToProvider(target, input); }
        catch (IOException | RuntimeException failure) {
            if (previous.exists()) {
                try { restorePrevious(target, previous); }
                catch (IOException | RuntimeException e) { throw new IOException("Previous bytes are protected on this device. Reconnect and retry the same backup file."); }
            }
            throw new IOException("File write failed. Check storage, connectivity and provider access.");
        }
        if (previous.exists() && !previous.delete()) throw new IOException("Could not finish the backup update. Retry this file.");
    }
}
