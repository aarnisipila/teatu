package fi.kamerasuunnittelija;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * Kamerasuunnittelija – natiivi kuori, joka näyttää HTML5 Canvas -sovelluksen
 * WebView-näkymässä. Sovelluksen tiedostot palvellaan assets-kansiosta
 * https-osoitteen kautta, jolloin selaimen tallennusrajapinnat toimivat
 * luotettavasti. Tiedostojen avaus ja tallennus hoidetaan Androidin
 * tiedostovalitsimella (Storage Access Framework).
 */
public class MainActivity extends Activity {

    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + ASSET_HOST + "/www/index.html";
    private static final int REQUEST_OPEN_FILE = 1001;
    private static final int REQUEST_SAVE_FILE = 1002;

    private FrameLayout root;
    private WebView webView;
    private ValueCallback<Uri[]> fileCallback;
    private byte[] pendingSaveBytes;
    private String pendingSaveName;
    private WebView printWebView;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#151C24"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0F141A"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        applyEdgeToEdgeInsets();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(true);

        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        webView.setWebViewClient(new AssetWebViewClient());
        webView.setWebChromeClient(new ChooserChromeClient());

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(START_URL);
        }
    }

    /** Android 15 pakottaa reunasta reunaan -näkymän: lisätään tilaa järjestelmäpalkeille ja näppäimistölle. */
    private void applyEdgeToEdgeInsets() {
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout()
                        | WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) {
            webView.evaluateJavascript("window.flushAutosave && window.flushAutosave();", null);
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidBridge");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript("(window.handleBack ? window.handleBack() : false)", value -> {
            if (!"true".equals(value)) {
                webView.evaluateJavascript("window.flushAutosave && window.flushAutosave();", null);
                finish();
            }
        });
    }

    @SuppressWarnings("deprecation")
    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQUEST_OPEN_FILE) {
            if (fileCallback != null) {
                Uri[] result = null;
                if (resultCode == RESULT_OK && data != null) {
                    if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                        result = new Uri[]{data.getClipData().getItemAt(0).getUri()};
                    } else if (data.getData() != null) {
                        result = new Uri[]{data.getData()};
                    }
                }
                fileCallback.onReceiveValue(result);
                fileCallback = null;
            }
            return;
        }
        if (requestCode == REQUEST_SAVE_FILE) {
            byte[] bytes = pendingSaveBytes;
            String name = pendingSaveName;
            pendingSaveBytes = null;
            pendingSaveName = null;
            if (resultCode != RESULT_OK || data == null || data.getData() == null || bytes == null) {
                notifySave(false, "Tallennus peruttu");
                return;
            }
            Uri uri = data.getData();
            OutputStream out = null;
            try {
                try {
                    out = getContentResolver().openOutputStream(uri, "wt");
                } catch (Exception truncateNotSupported) {
                    out = getContentResolver().openOutputStream(uri, "w");
                }
                if (out == null) {
                    throw new IOException("Tiedostoa ei voitu avata kirjoitettavaksi");
                }
                out.write(bytes);
                out.flush();
                notifySave(true, "Tallennettu: " + (name != null ? name : "tiedosto"));
            } catch (Exception e) {
                notifySave(false, "Tallennus epäonnistui: " + e.getMessage());
            } finally {
                if (out != null) {
                    try {
                        out.close();
                    } catch (IOException ignored) {
                        // Suljetaan hiljaisesti
                    }
                }
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private void notifySave(boolean ok, String message) {
        if (webView == null) {
            Toast.makeText(this, message, Toast.LENGTH_LONG).show();
            return;
        }
        String js = "window.onNativeSave && window.onNativeSave(" + ok + "," + JSONObject.quote(message) + ");";
        webView.evaluateJavascript(js, null);
    }

    private void startSave(String fileName, String mimeType, byte[] bytes) {
        runOnUiThread(() -> {
            pendingSaveBytes = bytes;
            pendingSaveName = fileName;
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(mimeType == null || mimeType.isEmpty() ? "application/octet-stream" : mimeType);
            intent.putExtra(Intent.EXTRA_TITLE, fileName);
            try {
                startActivityForResult(intent, REQUEST_SAVE_FILE);
            } catch (ActivityNotFoundException e) {
                pendingSaveBytes = null;
                pendingSaveName = null;
                notifySave(false, "Laitteesta ei löytynyt tiedostojen tallennussovellusta");
            }
        });
    }

    /** Kirjoittaa tiedoston välimuistiin ja avaa Androidin jakovalikon (sähköposti, WhatsApp, Drive …). */
    private void shareBytes(String fileName, String mimeType, byte[] bytes) {
        runOnUiThread(() -> {
            try {
                String safe = (fileName == null || fileName.isEmpty() ? "tiedosto" : fileName)
                        .replaceAll("[\\\\/:*?\"<>|]", "_");
                File dir = ShareProvider.shareDir(MainActivity.this);
                File[] old = dir.listFiles();
                long limit = System.currentTimeMillis() - 30L * 60L * 1000L;
                if (old != null) {
                    for (File f : old) {
                        if (f.lastModified() < limit) {
                            //noinspection ResultOfMethodCallIgnored
                            f.delete();
                        }
                    }
                }
                File out = new File(dir, safe);
                try (FileOutputStream fos = new FileOutputStream(out)) {
                    fos.write(bytes);
                }
                Uri uri = Uri.parse("content://" + ShareProvider.AUTHORITY + "/" + Uri.encode(safe));
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType(mimeType == null || mimeType.isEmpty() ? "application/octet-stream" : mimeType);
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.putExtra(Intent.EXTRA_SUBJECT, safe);
                send.setClipData(ClipData.newRawUri(safe, uri));
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(send, "Jaa tiedosto"));
            } catch (Exception e) {
                notifySave(false, "Jakaminen epäonnistui: " + e.getMessage());
            }
        });
    }

    /** Tulostaa HTML-raportin Androidin tulostuspalvelulla (valittavissa "Tallenna PDF-muodossa"). */
    private void printHtml(String html, String jobName) {
        runOnUiThread(() -> {
            WebView pv = new WebView(MainActivity.this);
            pv.getSettings().setJavaScriptEnabled(false);
            pv.setWebViewClient(new WebViewClient() {
                private boolean started = false;

                @Override
                public void onPageFinished(WebView view, String url) {
                    if (started) {
                        return;
                    }
                    started = true;
                    PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (pm == null) {
                        notifySave(false, "Tulostuspalvelua ei ole saatavilla");
                        return;
                    }
                    String name = jobName == null || jobName.isEmpty() ? "Kamerasuunnitelma" : jobName;
                    PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(name);
                    PrintAttributes attrs = new PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                            .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                            .build();
                    try {
                        pm.print(name, adapter, attrs);
                    } catch (Exception e) {
                        notifySave(false, "Tulostus epäonnistui: " + e.getMessage());
                    }
                }
            });
            printWebView = pv;
            pv.loadDataWithBaseURL("https://" + ASSET_HOST + "/www/", html == null ? "" : html,
                    "text/html", "UTF-8", null);
        });
    }

    private static String sanitizeKey(String key) {
        if (key == null) {
            return "default";
        }
        String clean = key.replaceAll("[^A-Za-z0-9_-]", "");
        return clean.isEmpty() ? "default" : clean;
    }

    private static String guessMime(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    /** Palvelee assets-kansion tiedostot osoitteesta https://appassets.androidplatform.net/ */
    private class AssetWebViewClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (url != null && ASSET_HOST.equals(url.getHost())) {
                String path = url.getPath();
                if (path == null || path.equals("/") || path.isEmpty()) {
                    path = "/www/index.html";
                }
                if (path.startsWith("/")) {
                    path = path.substring(1);
                }
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-cache");
                headers.put("Access-Control-Allow-Origin", "*");
                try {
                    InputStream in = getAssets().open(path);
                    String mime = guessMime(path);
                    String encoding = mime.startsWith("text/") || mime.contains("javascript") || mime.contains("json")
                            ? "UTF-8" : null;
                    return new WebResourceResponse(mime, encoding, 200, "OK", headers, in);
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", headers,
                            new ByteArrayInputStream(new byte[0]));
                }
            }
            return super.shouldInterceptRequest(view, request);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (url != null && ASSET_HOST.equals(url.getHost())) {
                return false;
            }
            if (url != null) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (ActivityNotFoundException ignored) {
                    // Ei selainta – ohitetaan
                }
            }
            return true;
        }
    }

    /** Avaa Androidin tiedosto- / galleriavalitsimen HTML:n <input type="file"> -kentälle. */
    private class ChooserChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (fileCallback != null) {
                fileCallback.onReceiveValue(null);
            }
            fileCallback = callback;

            boolean images = false;
            String[] accept = params != null ? params.getAcceptTypes() : null;
            if (accept != null) {
                for (String a : accept) {
                    if (a != null && a.toLowerCase().contains("image")) {
                        images = true;
                        break;
                    }
                }
            }

            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            if (images) {
                intent.setType("image/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/png", "image/jpeg", "image/webp"});
            } else {
                intent.setType("*/*");
            }
            try {
                startActivityForResult(Intent.createChooser(intent,
                        images ? "Valitse taustakuva" : "Valitse projektitiedosto"), REQUEST_OPEN_FILE);
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                Toast.makeText(MainActivity.this, "Tiedostovalitsinta ei löytynyt", Toast.LENGTH_LONG).show();
                return false;
            }
            return true;
        }
    }

    /** JavaScript-silta: window.AndroidBridge */
    private class Bridge {
        @JavascriptInterface
        public void saveText(String fileName, String mimeType, String text) {
            byte[] bytes = text == null ? new byte[0] : text.getBytes(StandardCharsets.UTF_8);
            startSave(fileName, mimeType, bytes);
        }

        @JavascriptInterface
        public void saveBase64(String fileName, String mimeType, String base64) {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                startSave(fileName, mimeType, bytes);
            } catch (IllegalArgumentException e) {
                runOnUiThread(() -> notifySave(false, "Virheellinen tiedostodata"));
            }
        }

        @JavascriptInterface
        public void shareText(String fileName, String mimeType, String text) {
            shareBytes(fileName, mimeType, text == null ? new byte[0] : text.getBytes(StandardCharsets.UTF_8));
        }

        @JavascriptInterface
        public void shareBase64(String fileName, String mimeType, String base64) {
            try {
                shareBytes(fileName, mimeType, Base64.decode(base64, Base64.DEFAULT));
            } catch (IllegalArgumentException e) {
                runOnUiThread(() -> notifySave(false, "Virheellinen tiedostodata"));
            }
        }

        @JavascriptInterface
        public void printHtml(String html, String jobName) {
            MainActivity.this.printHtml(html, jobName);
        }

        @JavascriptInterface
        public boolean writeStore(String key, String content) {
            File target = new File(getFilesDir(), "store_" + sanitizeKey(key) + ".dat");
            File tmp = new File(getFilesDir(), "store_" + sanitizeKey(key) + ".tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write((content == null ? "" : content).getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            } catch (IOException e) {
                return false;
            }
            if (target.exists() && !target.delete()) {
                return false;
            }
            return tmp.renameTo(target);
        }

        @JavascriptInterface
        public String readStore(String key) {
            File target = new File(getFilesDir(), "store_" + sanitizeKey(key) + ".dat");
            if (!target.exists()) {
                return "";
            }
            try (FileInputStream in = new FileInputStream(target);
                 ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
                byte[] chunk = new byte[65536];
                int n;
                while ((n = in.read(chunk)) != -1) {
                    buffer.write(chunk, 0, n);
                }
                return new String(buffer.toByteArray(), StandardCharsets.UTF_8);
            } catch (IOException e) {
                return "";
            }
        }

        @JavascriptInterface
        public void toast(String message) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show());
        }

        @JavascriptInterface
        public String appVersion() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "";
            }
        }
    }
}
