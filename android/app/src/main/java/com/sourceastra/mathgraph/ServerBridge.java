package com.sourceastra.mathgraph;

public interface ServerBridge {
    interface ReadyCallback {
        void onReady(String url, String subtitle);
        void onError(String message);
    }

    void startAndConnect(MainActivity activity, ReadyCallback callback);

    boolean isConfigurable();

    void openSettings(MainActivity activity, Runnable onUpdated);

    String getInitialStatusText();
}
