package com.sourceastra.mathgraph;

import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;

import com.chaquo.python.PyObject;
import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class FlavorBackend implements ServerBridge {
    private static final ExecutorService SERVER_EXEC = Executors.newSingleThreadExecutor();
    private static final Object LOCK = new Object();
    private static volatile int activePort = 0;
    private static volatile File activeDataDir = null;
    private static volatile File activeLogFile = null;

    @Override
    public boolean isConfigurable() {
        return false;
    }

    @Override
    public String getInitialStatusText() {
        return "正在启动本机 Python 数学引擎…";
    }

    @Override
    public void startAndConnect(MainActivity activity, ReadyCallback callback) {
        final Context appCtx = activity.getApplicationContext();
        SERVER_EXEC.execute(() -> {
            try {
                int port = ensureLocalServer(appCtx);
                String baseUrl = "http://127.0.0.1:" + port;
                waitUntilHealthy(baseUrl);
                callback.onReady(baseUrl + "/", "本机服务端 · 127.0.0.1:" + port);
            } catch (Throwable t) {
                String msg = t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName();
                callback.onError("本机服务启动失败：\n" + msg);
            }
        });
    }

    @Override
    public void openSettings(MainActivity activity, Runnable onUpdated) {
        String url = activePort > 0 ? ("http://127.0.0.1:" + activePort + "/") : "未启动";
        String dataPath = activeDataDir != null ? activeDataDir.getAbsolutePath() : "";
        String logTail = readLogTail(activeLogFile, 25);

        String msg = "运行模式：安卓端内嵌服务端 (Python 3.12 + SQLite FTS5)\n"
            + "本机地址：" + url + "\n"
            + "数据目录：" + dataPath + "\n\n"
            + "最近日志：\n" + (logTail.isEmpty() ? "(暂无日志)" : logTail);

        new AlertDialog.Builder(activity)
            .setTitle("本地服务状态")
            .setMessage(msg)
            .setPositiveButton("确定", null)
            .setNeutralButton("重新加载", (d, w) -> {
                if (onUpdated != null) onUpdated.run();
            })
            .show();
    }

    private static int ensureLocalServer(Context ctx) throws Exception {
        synchronized (LOCK) {
            if (activePort > 0) {
                return activePort;
            }
            File appDir = extractAppAssets(ctx);
            File dataDir = new File(ctx.getFilesDir(), "math-atlas");
            File logDir = new File(ctx.getFilesDir(), "logs");
            dataDir.mkdirs();
            logDir.mkdirs();
            File logFile = new File(logDir, "runtime.log");

            activeDataDir = dataDir;
            activeLogFile = logFile;

            if (!Python.isStarted()) {
                Python.start(new AndroidPlatform(ctx));
            }
            Python py = Python.getInstance();
            PyObject entry = py.getModule("android_entry");
            PyObject portObj = entry.callAttr(
                "start_server",
                dataDir.getAbsolutePath(),
                appDir.getAbsolutePath(),
                logFile.getAbsolutePath()
            );
            activePort = portObj.toInt();
            return activePort;
        }
    }

    private static File extractAppAssets(Context ctx) throws Exception {
        File outDir = new File(ctx.getFilesDir(), "mathgraph-app");
        outDir.mkdirs();
        String stamp = BuildConfig.VERSION_NAME + "_" + BuildConfig.VERSION_CODE;
        SharedPreferences sp = ctx.getSharedPreferences("mathgraph_assets", Context.MODE_PRIVATE);
        String prev = sp.getString("stamp", "");

        String[] files = {"index.html", "chapters_base.json", "kg_base.json"};
        boolean needCopy = !stamp.equals(prev);
        if (!needCopy) {
            for (String f : files) {
                if (!new File(outDir, f).isFile()) {
                    needCopy = true;
                    break;
                }
            }
        }
        if (needCopy) {
            byte[] buf = new byte[16384];
            for (String f : files) {
                File dst = new File(outDir, f);
                try (InputStream in = ctx.getAssets().open("app/" + f);
                     FileOutputStream out = new FileOutputStream(dst)) {
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                    }
                }
            }
            sp.edit().putString("stamp", stamp).apply();
        }
        return outDir;
    }

    private static void waitUntilHealthy(String baseUrl) throws Exception {
        long deadline = System.currentTimeMillis() + 25000L;
        Exception last = null;
        while (System.currentTimeMillis() < deadline) {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(baseUrl + "/api/health").openConnection();
                conn.setConnectTimeout(1000);
                conn.setReadTimeout(1000);
                if (conn.getResponseCode() == 200) {
                    return;
                }
            } catch (Exception e) {
                last = e;
            } finally {
                if (conn != null) conn.disconnect();
            }
            Thread.sleep(150);
        }
        throw new IllegalStateException("本地服务超时未就绪" + (last != null ? "：" + last.getMessage() : ""));
    }

    private static String readLogTail(File logFile, int maxLines) {
        if (logFile == null || !logFile.isFile()) return "";
        try (BufferedReader br = new BufferedReader(new InputStreamReader(new java.io.FileInputStream(logFile)))) {
            java.util.ArrayDeque<String> ring = new java.util.ArrayDeque<>(maxLines);
            String line;
            while ((line = br.readLine()) != null) {
                if (ring.size() == maxLines) ring.removeFirst();
                ring.addLast(line);
            }
            StringBuilder sb = new StringBuilder();
            for (String l : ring) {
                sb.append(l).append('\n');
            }
            return sb.toString().trim();
        } catch (Exception ignored) {
            return "";
        }
    }
}
