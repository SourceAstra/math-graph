package com.sourceastra.mathgraph;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileOutputStream;

public final class AndroidPdfHelper {
    private AndroidPdfHelper() {}

    public static int renderPdfPages(String pdfPath, String outDir, int maxSide) throws Exception {
        File pdfFile = new File(pdfPath);
        File dir = new File(outDir);
        if (!dir.exists()) {
            dir.mkdirs();
        }
        try (ParcelFileDescriptor pfd = ParcelFileDescriptor.open(pdfFile, ParcelFileDescriptor.MODE_READ_ONLY);
             PdfRenderer renderer = new PdfRenderer(pfd)) {
            int count = renderer.getPageCount();
            for (int i = 0; i < count; i++) {
                try (PdfRenderer.Page page = renderer.openPage(i)) {
                    int pw = Math.max(1, page.getWidth());
                    int ph = Math.max(1, page.getHeight());
                    float scale = Math.min(2.2f, (float) maxSide / Math.max(pw, ph));
                    int w = Math.max(1, Math.round(pw * scale));
                    int h = Math.max(1, Math.round(ph * scale));
                    Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                    try {
                        new Canvas(bmp).drawColor(Color.WHITE);
                        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                        File outImg = new File(dir, "page_" + (i + 1) + ".jpg");
                        try (FileOutputStream fos = new FileOutputStream(outImg)) {
                            bmp.compress(Bitmap.CompressFormat.JPEG, 86, fos);
                        }
                    } finally {
                        bmp.recycle();
                    }
                }
            }
            return count;
        }
    }
}
