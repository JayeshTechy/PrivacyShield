
package com.privacyshield.service;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

@Service
public class ManualPdfRedactionService {

    private static final float DPI = 200f;

    private final ObjectMapper mapper = new ObjectMapper();

    public byte[] redact(byte[] pdfBytes, String rectanglesJson)
            throws IOException {

        JsonNode rectangles = mapper.readTree(rectanglesJson);

        if (rectangles == null || !rectangles.isArray()
                || rectangles.isEmpty()) {
            throw new IllegalArgumentException(
                    "Select at least one area to redact."
            );
        }

        try (
                PDDocument source = Loader.loadPDF(pdfBytes);
                PDDocument output = new PDDocument();
                ByteArrayOutputStream bytes = new ByteArrayOutputStream()
        ) {

            PDFRenderer renderer = new PDFRenderer(source);

            for (int pageIndex = 0;
                 pageIndex < source.getNumberOfPages();
                 pageIndex++) {

                BufferedImage image = renderer.renderImageWithDPI(
                        pageIndex, DPI, ImageType.RGB
                );

                Graphics2D graphics = image.createGraphics();

                graphics.setRenderingHint(
                        RenderingHints.KEY_ANTIALIASING,
                        RenderingHints.VALUE_ANTIALIAS_OFF
                );

                graphics.setColor(Color.BLACK);

                for (JsonNode item : rectangles) {

                    int selectedPage = item.has("pageIndex")
                            ? item.path("pageIndex").asInt(-1)
                            : item.path("page").asInt(-1);

                    if (selectedPage != pageIndex) {
                        continue;
                    }

                    double x = item.path("x").asDouble(Double.NaN);
                    double y = item.path("y").asDouble(Double.NaN);
                    double width = item.path("width").asDouble(Double.NaN);
                    double height = item.path("height").asDouble(Double.NaN);

                    if (!Double.isFinite(x) || !Double.isFinite(y)
                            || !Double.isFinite(width)
                            || !Double.isFinite(height)
                            || width <= 0 || height <= 0) {
                        continue;
                    }

                    x = Math.max(0, Math.min(1, x));
                    y = Math.max(0, Math.min(1, y));
                    width = Math.max(0, Math.min(1 - x, width));
                    height = Math.max(0, Math.min(1 - y, height));

                    int left = (int) Math.floor(x * image.getWidth());
                    int top = (int) Math.floor(y * image.getHeight());
                    int w = (int) Math.ceil(width * image.getWidth());
                    int h = (int) Math.ceil(height * image.getHeight());

                    if (w > 0 && h > 0) {
                        graphics.fillRect(left, top, w, h);
                    }
                }

                graphics.dispose();

                PDRectangle originalSize =
                        source.getPage(pageIndex).getMediaBox();

                float pageWidth = originalSize.getWidth();
                float pageHeight = originalSize.getHeight();

                PDPage newPage = new PDPage(
                        new PDRectangle(pageWidth, pageHeight)
                );

                output.addPage(newPage);

                PDImageXObject pageImage =
                        LosslessFactory.createFromImage(output, image);

                try (PDPageContentStream content =
                             new PDPageContentStream(output, newPage)) {

                    content.drawImage(
                            pageImage, 0, 0, pageWidth, pageHeight
                    );
                }

                image.flush();
            }

            output.save(bytes);
            return bytes.toByteArray();
        }
    }
}
