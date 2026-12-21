
package com.privacyshield.service;

import com.privacyshield.service.RedactionBoxFinder.RedactionBox;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Rectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

@Service
public class PdfRedactionService {

    private static final float DPI = 200f;
    private static final float SCALE = DPI / 72f;

    public String extractText(byte[] pdfBytes) throws IOException {
        try (PDDocument document = Loader.loadPDF(pdfBytes)) {
            PDFTextStripper stripper = new PDFTextStripper();
            return stripper.getText(document);
        }
    }

    /**
     * Redacts only the exact values selected by the user.
     * Each original page is rendered and its selected values
     * are covered with permanent black pixels.
     *
     * The output contains image-only pages, not the original
     * searchable text layer.
     */
    public byte[] redactPdfPreservingLayout(
            byte[] inputPdfBytes,
            List<String> selectedValues
    ) throws IOException {

        if (selectedValues == null || selectedValues.isEmpty()) {
            throw new IllegalArgumentException(
                    "Select at least one value to redact."
            );
        }

        List<Pattern> patterns = buildPatterns(selectedValues);

        try (
                PDDocument original = Loader.loadPDF(inputPdfBytes);
                PDDocument output = new PDDocument();
                ByteArrayOutputStream baos = new ByteArrayOutputStream()
        ) {

            // Find the positions of selected values.
            RedactionBoxFinder finder =
                    new RedactionBoxFinder(patterns);

            finder.getText(original);

            Map<Integer, List<RedactionBox>> boxesByPage =
                    finder.getBoxesByPage();

            PDFRenderer renderer = new PDFRenderer(original);

            // Process every original page.
            for (int pageIndex = 0;
                 pageIndex < original.getNumberOfPages();
                 pageIndex++) {

                BufferedImage pageImage =
                        renderer.renderImageWithDPI(
                                pageIndex,
                                DPI,
                                ImageType.RGB
                        );

                Graphics2D graphics = pageImage.createGraphics();

                graphics.setRenderingHint(
                        RenderingHints.KEY_ANTIALIASING,
                        RenderingHints.VALUE_ANTIALIAS_OFF
                );

                List<RedactionBox> boxes =
                        boxesByPage.getOrDefault(
                                pageIndex,
                                List.of()
                        );

                // Permanently cover selected values.
                for (RedactionBox item : boxes) {

                    Rectangle2D box = item.rect();

                    int x = Math.max(
                            0,
                            (int) Math.floor(box.getX() * SCALE)
                    );

                    int y = Math.max(
                            0,
                            (int) Math.floor(box.getY() * SCALE)
                    );

                    int width = (int) Math.ceil(
                            box.getWidth() * SCALE
                    );

                    int height = (int) Math.ceil(
                            box.getHeight() * SCALE
                    );

                    width = Math.min(
                            width,
                            pageImage.getWidth() - x
                    );

                    height = Math.min(
                            height,
                            pageImage.getHeight() - y
                    );

                    if (width <= 0 || height <= 0) {
                        continue;
                    }

                    // Solid black redaction.
                    graphics.setColor(Color.BLACK);

                    graphics.fillRect(
                            x,
                            y,
                            width,
                            height
                    );
                }

                graphics.dispose();

                // Preserve the rendered page dimensions.
                float pageWidth =
                        pageImage.getWidth() / SCALE;

                float pageHeight =
                        pageImage.getHeight() / SCALE;

                PDPage newPage = new PDPage(
                        new PDRectangle(pageWidth, pageHeight)
                );

                output.addPage(newPage);

                // Embed the redacted page as an image.
                PDImageXObject image =
                        LosslessFactory.createFromImage(
                                output,
                                pageImage
                        );

                try (
                        PDPageContentStream content =
                                new PDPageContentStream(
                                        output,
                                        newPage
                                )
                ) {
                    content.drawImage(
                            image,
                            0,
                            0,
                            pageWidth,
                            pageHeight
                    );
                }

                pageImage.flush();
            }

            output.save(baos);

            return baos.toByteArray();
        }
    }

    /**
     * Build literal patterns from the user's selected values.
     * This avoids redacting unrelated values that were not selected.
     */
    private List<Pattern> buildPatterns(List<String> selectedValues) {

        List<Pattern> patterns = new ArrayList<>();

        for (String value : selectedValues) {

            if (value == null || value.isBlank()) {
                continue;
            }

            patterns.add(
                    Pattern.compile(
                            Pattern.quote(value.trim()),
                            Pattern.CASE_INSENSITIVE
                    )
            );
        }

        return patterns;
    }

    public List<String> findLeakedValues(
            byte[] redactedPdfBytes,
            List<String> originalValues
    ) throws IOException {

        String extracted = extractText(redactedPdfBytes);

        List<String> leaked = new ArrayList<>();

        for (String value : originalValues) {

            if (value != null &&
                    !value.isBlank() &&
                    extracted.contains(value.trim())) {

                leaked.add(value.trim());
            }
        }

        return leaked;
    }
}
