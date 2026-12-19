package com.sourceastra.mathgraph;

import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.text.InputType;
import android.text.TextUtils;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class FlavorBackend implements ServerBridge {
    private static final String PREFS = "math_graph_client";
    private static final String KEY_URL = "server_url";
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();

    @Override
    public boolean isConfigurable() {
        return true;
    }

    @Override
    public String getInitialStatusText() {
        return "正在连接 math-graph 服务端…";
    }

    @Override
    public void startAndConnect(MainActivity activity, ReadyCallback callback) {
        String saved = getSavedUrl(activity);
        if (TextUtils.isEmpty(saved)) {
            activity.runOnUiThread(() -> openSettings(activity, () -> startAndConnect(activity, callback)));
            return;
        }
        String normalized = normalizeUrl(saved);
        IO.execute(() -> {
            String err = probeHealth(normalized);
            if (err == null) {
                callback.onReady(normalized + "/", normalized);
            } else {
                callback.onError("无法连接服务端：" + normalized + "\n原因：" + err);
            }
        });
    }

    @Override
    public void openSettings(MainActivity activity, Runnable onUpdated) {
        String current = getSavedUrl(activity);

        LinearLayout box = new LinearLayout(activity);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = Math.round(20 * activity.getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad / 2, pad, 0);

        TextView hint = new TextView(activity);
        hint.setText("请输入局域网或公网部署的 math-graph 服务地址（如 http://192.168.1.10:8765）：");
        hint.setTextSize(13f);

        EditText input = new EditText(activity);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint("http://192.168.1.10:8765");
        input.setSingleLine(true);
        if (!TextUtils.isEmpty(current)) {
            input.setText(current);
            input.setSelection(current.length());
        }

        box.addView(hint);
        box.addView(input);

        new AlertDialog.Builder(activity)
            .setTitle("服务器地址设置")
            .setView(box)
            .setCancelable(!TextUtils.isEmpty(current))
            .setPositiveButton("连接并保存", (d, w) -> {
                String val = normalizeUrl(input.getText() != null ? input.getText().toString() : "");
                if (!TextUtils.isEmpty(val)) {
                    saveUrl(activity, val);
                    if (onUpdated != null) onUpdated.run();
                }
            })
            .setNegativeButton(TextUtils.isEmpty(current) ? "退出" : "取消", (d, w) -> {
                if (TextUtils.isEmpty(current)) {
                    activity.finish();
                }
            })
            .show();
    }

    private static String getSavedUrl(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return sp.getString(KEY_URL, "").trim();
    }

    private static void saveUrl(Context ctx, String url) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_URL, url)
            .apply();
    }

    private static String normalizeUrl(String raw) {
        String s = raw == null ? "" : raw.trim();
        while (s.endsWith("/")) {
            s = s.substring(0, s.length() - 1);
        }
        if (!s.isEmpty() && !s.startsWith("http://") && !s.startsWith("https://")) {
            s = "http://" + s;
        }
        return s;
    }

    private static String probeHealth(String baseUrl) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(baseUrl + "/api/health");
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(3500);
            conn.setReadTimeout(3500);
            conn.setRequestMethod("GET");
            int code = conn.getResponseCode();
            if (code != 200) {
                return "HTTP " + code;
            }
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream()))) {
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                if (!sb.toString().contains("\"ok\"")) {
                    return "健康检查响应异常";
                }
            }
            return null;
        } catch (Exception e) {
            return e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
