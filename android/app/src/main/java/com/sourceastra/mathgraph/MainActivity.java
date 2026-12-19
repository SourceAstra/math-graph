package com.sourceastra.mathgraph;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.provider.MediaStore;
import android.text.TextUtils;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends AppCompatActivity {
    private WebView webView;
    private ProgressBar loadProgress;
    private LinearLayout loadingOverlay;
    private TextView loadingText;
    private LinearLayout errorOverlay;
    private TextView errorText;
    private TextView titleSubtitle;
    private String currentBaseUrl = "";
    private final ServerBridge bridge = new FlavorBackend();

    private ValueCallback<Uri[]> filePathCallback;
    private Uri pendingCameraUri;
    private WebChromeClient.FileChooserParams pendingChooserParams;

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
        registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            if (filePathCallback == null) {
                return;
            }
            Uri[] uris = null;
            if (result.getResultCode() == RESULT_OK) {
                Intent data = result.getData();
                if (data != null && data.getClipData() != null) {
                    ClipData clip = data.getClipData();
                    List<Uri> list = new ArrayList<>();
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        Uri u = clip.getItemAt(i).getUri();
                        if (u != null) list.add(u);
                    }
                    if (!list.isEmpty()) uris = list.toArray(new Uri[0]);
                } else if (data != null && data.getData() != null) {
                    uris = new Uri[]{data.getData()};
                } else if (pendingCameraUri != null) {
                    uris = new Uri[]{pendingCameraUri};
                }
            }
            pendingCameraUri = null;
            pendingChooserParams = null;
            ValueCallback<Uri[]> cb = filePathCallback;
            filePathCallback = null;
            cb.onReceiveValue(uris);
        });

    private final ActivityResultLauncher<String> cameraPermLauncher =
        registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> {
            if (pendingChooserParams != null && filePathCallback != null) {
                launchFileChooserInternal(pendingChooserParams, granted);
            }
        });

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        buildUi();
        configureBackPress();
        connectBackend();
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()
        ));
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#F5F6F4"));

        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setBackgroundColor(Color.parseColor("#2D6A4F"));
        topBar.setPadding(dp(12), dp(6), dp(8), dp(6));

        LinearLayout titleBox = new LinearLayout(this);
        titleBox.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        titleBox.setLayoutParams(titleLp);

        TextView titleTv = new TextView(this);
        titleTv.setText(getString(R.string.app_name));
        titleTv.setTextColor(Color.WHITE);
        titleTv.setTextSize(15f);
        titleTv.setSingleLine(true);

        titleSubtitle = new TextView(this);
        titleSubtitle.setText(bridge.getInitialStatusText());
        titleSubtitle.setTextColor(Color.parseColor("#D8F3DC"));
        titleSubtitle.setTextSize(11f);
        titleSubtitle.setSingleLine(true);
        titleSubtitle.setEllipsize(TextUtils.TruncateAt.END);

        titleBox.addView(titleTv);
        titleBox.addView(titleSubtitle);

        Button refreshBtn = makeHeaderButton("刷新");
        refreshBtn.setOnClickListener(v -> {
            if (!TextUtils.isEmpty(currentBaseUrl) && webView.getUrl() != null) {
                errorOverlay.setVisibility(View.GONE);
                webView.reload();
            } else {
                connectBackend();
            }
        });

        Button settingsBtn = makeHeaderButton(bridge.isConfigurable() ? "切换服务" : "服务状态");
        settingsBtn.setOnClickListener(v -> bridge.openSettings(this, this::connectBackend));

        topBar.addView(titleBox);
        topBar.addView(refreshBtn);
        topBar.addView(settingsBtn);

        loadProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        loadProgress.setMax(100);
        loadProgress.setVisibility(View.GONE);
        LinearLayout.LayoutParams progLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3));

        FrameLayout content = new FrameLayout(this);
        LinearLayout.LayoutParams contentLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);

        webView = new WebView(this);
        configureWebView(webView);
        content.addView(webView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
        ));

        loadingOverlay = new LinearLayout(this);
        loadingOverlay.setOrientation(LinearLayout.VERTICAL);
        loadingOverlay.setGravity(Gravity.CENTER);
        loadingOverlay.setBackgroundColor(Color.parseColor("#F7F9F7"));
        loadingOverlay.setPadding(dp(24), dp(24), dp(24), dp(24));

        ProgressBar spinner = new ProgressBar(this);
        loadingText = new TextView(this);
        loadingText.setText(bridge.getInitialStatusText());
        loadingText.setTextColor(Color.parseColor("#1F2937"));
        loadingText.setTextSize(15f);
        loadingText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams ltLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT
        );
        ltLp.topMargin = dp(14);
        loadingOverlay.addView(spinner);
        loadingOverlay.addView(loadingText, ltLp);
        content.addView(loadingOverlay, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
        ));

        errorOverlay = new LinearLayout(this);
        errorOverlay.setOrientation(LinearLayout.VERTICAL);
        errorOverlay.setGravity(Gravity.CENTER);
        errorOverlay.setBackgroundColor(Color.parseColor("#FAF8F5"));
        errorOverlay.setPadding(dp(28), dp(28), dp(28), dp(28));
        errorOverlay.setVisibility(View.GONE);

        errorText = new TextView(this);
        errorText.setTextColor(Color.parseColor("#991B1B"));
        errorText.setTextSize(14f);
        errorText.setGravity(Gravity.CENTER);

        LinearLayout errBtns = new LinearLayout(this);
        errBtns.setOrientation(LinearLayout.HORIZONTAL);
        errBtns.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams ebLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT
        );
        ebLp.topMargin = dp(16);

        Button retryBtn = new Button(this);
        retryBtn.setText("重试连接");
        retryBtn.setOnClickListener(v -> connectBackend());
        errBtns.addView(retryBtn);

        if (bridge.isConfigurable()) {
            Button cfgBtn = new Button(this);
            cfgBtn.setText("修改服务器地址");
            LinearLayout.LayoutParams cfgLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT
            );
            cfgLp.leftMargin = dp(10);
            cfgBtn.setOnClickListener(v -> bridge.openSettings(this, this::connectBackend));
            errBtns.addView(cfgBtn, cfgLp);
        }

        errorOverlay.addView(errorText);
        errorOverlay.addView(errBtns, ebLp);
        content.addView(errorOverlay, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
        ));

        root.addView(topBar);
        root.addView(loadProgress, progLp);
        root.addView(content, contentLp);
        setContentView(root);
    }

    private Button makeHeaderButton(String label) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextSize(12f);
        b.setTextColor(Color.WHITE);
        b.setBackgroundColor(Color.parseColor("#1B4332"));
        b.setAllCaps(false);
        b.setPadding(dp(10), dp(4), dp(10), dp(4));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, dp(32)
        );
        lp.leftMargin = dp(6);
        b.setLayoutParams(lp);
        return b;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView wv) {
        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setSupportMultipleWindows(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(wv, true);

        wv.addJavascriptInterface(new ExportBridge(), "AndroidExport");

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
                if (!scheme.equals("http") && !scheme.equals("https")) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                    }
                    return true;
                }
                if (isSameOrigin(uri)) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                CookieManager.getInstance().flush();
                loadingOverlay.setVisibility(View.GONE);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {
                    String desc = error != null && error.getDescription() != null
                        ? error.getDescription().toString()
                        : "网络请求失败";
                    showError("页面加载失败：" + desc + "\n" + currentBaseUrl);
                }
            }
        });

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress >= 100) {
                    loadProgress.setVisibility(View.GONE);
                } else {
                    loadProgress.setVisibility(View.VISIBLE);
                    loadProgress.setProgress(newProgress);
                }
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                WebView tmp = new WebView(MainActivity.this);
                tmp.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                        Uri uri = request.getUrl();
                        if (uri != null) {
                            if (isSameOrigin(uri)) {
                                webView.loadUrl(uri.toString());
                            } else {
                                try {
                                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                                } catch (Exception ignored) {
                                }
                            }
                        }
                        v.destroy();
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(tmp);
                resultMsg.sendToTarget();
                return true;
            }

            @Override
            public boolean onShowFileChooser(
                WebView webView,
                ValueCallback<Uri[]> filePathCallback,
                FileChooserParams fileChooserParams
            ) {
                if (MainActivity.this.filePathCallback != null) {
                    MainActivity.this.filePathCallback.onReceiveValue(null);
                }
                MainActivity.this.filePathCallback = filePathCallback;
                pendingChooserParams = fileChooserParams;

                boolean acceptsImage = acceptsImages(fileChooserParams);
                boolean hasCameraPerm = ContextCompat.checkSelfPermission(
                    MainActivity.this, Manifest.permission.CAMERA
                ) == PackageManager.PERMISSION_GRANTED;

                if (acceptsImage && fileChooserParams.isCaptureEnabled() && !hasCameraPerm) {
                    cameraPermLauncher.launch(Manifest.permission.CAMERA);
                    return true;
                }
                launchFileChooserInternal(fileChooserParams, acceptsImage && hasCameraPerm);
                return true;
            }
        });

        wv.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                if (url == null) return;
                String fileName = URLUtil.guessFileName(url, contentDisposition, mimetype);
                if (url.startsWith("blob:") || url.startsWith("data:")) {
                    String safeName = fileName.replace("'", "");
                    String js = "(async function(){try{const r=await fetch('" + url.replace("'", "") + "');"
                        + "const b=await r.blob();const fr=new FileReader();"
                        + "fr.onloadend=function(){AndroidExport.saveDataUrl(fr.result,'" + safeName + "');};"
                        + "fr.readAsDataURL(b);}catch(e){AndroidExport.notifyError(String(e));}})();";
                    webView.evaluateJavascript(js, null);
                    return;
                }
                try {
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setTitle(fileName);
                    req.setDescription("正在下载 " + fileName);
                    String cookies = CookieManager.getInstance().getCookie(url);
                    if (!TextUtils.isEmpty(cookies)) {
                        req.addRequestHeader("Cookie", cookies);
                    }
                    if (!TextUtils.isEmpty(userAgent)) {
                        req.addRequestHeader("User-Agent", userAgent);
                    }
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
                    DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(req);
                        Toast.makeText(MainActivity.this, "已加入系统下载：" + fileName, Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "下载失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
                }
            }
        });
    }

    private boolean isSameOrigin(Uri target) {
        if (TextUtils.isEmpty(currentBaseUrl) || target == null) return false;
        Uri base = Uri.parse(currentBaseUrl);
        return TextUtils.equals(base.getScheme(), target.getScheme())
            && TextUtils.equals(base.getHost(), target.getHost())
            && base.getPort() == target.getPort();
    }

    private boolean acceptsImages(WebChromeClient.FileChooserParams params) {
        if (params == null || params.getAcceptTypes() == null) return true;
        for (String t : params.getAcceptTypes()) {
            if (t == null || t.isEmpty() || t.equals("*/*") || t.startsWith("image/") || t.contains("jpg") || t.contains("png")) {
                return true;
            }
        }
        return false;
    }

    private void launchFileChooserInternal(WebChromeClient.FileChooserParams params, boolean includeCamera) {
        Intent contentIntent = new Intent(Intent.ACTION_GET_CONTENT);
        contentIntent.addCategory(Intent.CATEGORY_OPENABLE);
        contentIntent.setType("*/*");
        if (params != null && params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
            contentIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }

        List<Intent> extraIntents = new ArrayList<>();
        if (includeCamera) {
            try {
                File photoFile = File.createTempFile("exam_capture_", ".jpg", getCacheDir());
                pendingCameraUri = FileProvider.getUriForFile(
                    this, getPackageName() + ".fileprovider", photoFile
                );
                Intent camIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                camIntent.putExtra(MediaStore.EXTRA_OUTPUT, pendingCameraUri);
                camIntent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                extraIntents.add(camIntent);
            } catch (Exception ignored) {
                pendingCameraUri = null;
            }
        }

        Intent chooser = Intent.createChooser(contentIntent, "选择试卷文件或拍照");
        if (!extraIntents.isEmpty()) {
            chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, extraIntents.toArray(new Intent[0]));
        }
        try {
            fileChooserLauncher.launch(chooser);
        } catch (Exception e) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(null);
                filePathCallback = null;
            }
            Toast.makeText(this, "无法打开文件选择器", Toast.LENGTH_SHORT).show();
        }
    }

    private void configureBackPress() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    finish();
                }
            }
        });
    }

    public void connectBackend() {
        errorOverlay.setVisibility(View.GONE);
        loadingOverlay.setVisibility(View.VISIBLE);
        loadingText.setText(bridge.getInitialStatusText());

        bridge.startAndConnect(this, new ServerBridge.ReadyCallback() {
            @Override
            public void onReady(String url, String subtitle) {
                runOnUiThread(() -> {
                    currentBaseUrl = url;
                    titleSubtitle.setText(subtitle);
                    errorOverlay.setVisibility(View.GONE);
                    webView.loadUrl(url);
                });
            }

            @Override
            public void onError(String message) {
                runOnUiThread(() -> showError(message));
            }
        });
    }

    private void showError(String message) {
        loadingOverlay.setVisibility(View.GONE);
        errorText.setText(message);
        errorOverlay.setVisibility(View.VISIBLE);
    }

    private class ExportBridge {
        @JavascriptInterface
        public void saveDataUrl(String dataUrl, String fileName) {
            try {
                int comma = dataUrl.indexOf(',');
                if (comma < 0) return;
                String header = dataUrl.substring(0, comma);
                String body = dataUrl.substring(comma + 1);
                byte[] bytes = header.contains(";base64")
                    ? Base64.decode(body, Base64.DEFAULT)
                    : Uri.decode(body).getBytes("UTF-8");

                String cleanName = TextUtils.isEmpty(fileName) ? "export.bin" : fileName;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Downloads.DISPLAY_NAME, cleanName);
                    cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri != null) {
                        try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                            if (out != null) out.write(bytes);
                        }
                    }
                } else {
                    File dst = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), cleanName);
                    try (FileOutputStream out = new FileOutputStream(dst)) {
                        out.write(bytes);
                    }
                }
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "已保存到下载目录：" + cleanName, Toast.LENGTH_SHORT).show());
            } catch (Exception e) {
                notifyError(e.getMessage());
            }
        }

        @JavascriptInterface
        public void notifyError(String msg) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, "导出失败：" + msg, Toast.LENGTH_LONG).show());
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
