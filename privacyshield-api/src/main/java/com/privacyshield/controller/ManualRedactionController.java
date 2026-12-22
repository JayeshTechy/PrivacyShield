
package com.privacyshield.controller;

import com.privacyshield.service.ManualPdfRedactionService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;

@RestController
@RequestMapping("/api/documents")
public class ManualRedactionController {

    private final ManualPdfRedactionService manualPdfRedactionService;

    public ManualRedactionController(
            ManualPdfRedactionService manualPdfRedactionService) {
        this.manualPdfRedactionService = manualPdfRedactionService;
    }

    @PostMapping(
            value = "/manual-redact",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    public ResponseEntity<byte[]> manualRedact(
            @RequestParam("file") MultipartFile file,
            @RequestParam("rectangles") String rectangles
    ) throws IOException {

        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Please upload a PDF.");
        }

        String filename = file.getOriginalFilename();

        if (filename == null ||
                !filename.toLowerCase().endsWith(".pdf")) {
            throw new IllegalArgumentException(
                    "Only PDF files are supported."
            );
        }

        byte[] result = manualPdfRedactionService.redact(
                file.getBytes(), rectangles
        );

        String outputName =
                filename.replaceFirst("(?i)\\.pdf$", "")
                        + "-redacted.pdf";

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" + outputName + "\""
                )
                .header(
                        "X-Redaction-Method",
                        "Rasterized-Permanent-Manual-Redaction"
                )
                .body(result);
    }
}
