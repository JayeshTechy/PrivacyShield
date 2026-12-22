
package com.privacyshield.controller;

import com.privacyshield.dto.DetectionResponse;
import com.privacyshield.entity.Scan;
import com.privacyshield.repository.ScanRepository;
import com.privacyshield.service.DetectionService;
import com.privacyshield.service.DocumentService;
import com.privacyshield.service.PdfRedactionService;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Arrays;
import java.util.List;

@RestController
@RequestMapping("/api/documents")
public class DocumentController {

    private final DocumentService documentService;
    private final DetectionService detectionService;
    private final PdfRedactionService pdfRedactionService;
    private final ScanRepository scanRepository;

    public DocumentController(
            DocumentService documentService,
            DetectionService detectionService,
            PdfRedactionService pdfRedactionService,
            ScanRepository scanRepository
    ) {
        this.documentService = documentService;
        this.detectionService = detectionService;
        this.pdfRedactionService = pdfRedactionService;
        this.scanRepository = scanRepository;
    }

    // SCAN UPLOADED DOCUMENT AND SAVE IT TO HISTORY
    @PostMapping(
            value = "/scan",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    public ResponseEntity<DetectionResponse> scanDocument(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "customKeywords", required = false)
            String customKeywords
    ) throws IOException {

        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Please upload a PDF.");
        }

        String originalName = file.getOriginalFilename();

        if (originalName == null ||
                !originalName.toLowerCase().endsWith(".pdf")) {
            throw new IllegalArgumentException("Only PDF files are supported.");
        }

        String text = documentService.extractText(file);

        List<String> keywords = parseCommaSeparated(customKeywords);

        DetectionResponse response =
                detectionService.detectSensitiveData(text, keywords);

        // Save every successful scan in the database.
        Scan scan = new Scan();

        scan.setFileName(originalName);
        scan.setRiskLevel(response.risk().level());
        scan.setRiskScore(response.risk().score());
        scan.setFindingsCount(response.totalDetected());

        scanRepository.save(scan);

        return ResponseEntity.ok(response);
    }

    // REDACT SELECTED VALUES FROM ORIGINAL PDF
    @PostMapping(
            value = "/redact",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    public ResponseEntity<byte[]> redactDocument(
            @RequestParam("file") MultipartFile file,

            @RequestParam(value = "valuesToRedact", required = false)
            String valuesToRedact,

            @RequestParam(value = "useCategoryTags", defaultValue = "true")
            boolean useCategoryTags,

            @RequestParam(value = "customKeywords", required = false)
            String customKeywords

    ) throws IOException {

        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Please upload a PDF.");
        }

        String originalName = file.getOriginalFilename();

        if (originalName == null ||
                !originalName.toLowerCase().endsWith(".pdf")) {
            throw new IllegalArgumentException(
                    "Only PDF files are supported for PDF redaction."
            );
        }

        List<String> selectedValues =
                parseCommaSeparated(valuesToRedact);

        if (selectedValues.isEmpty()) {
            throw new IllegalArgumentException(
                    "Select at least one sensitive value to redact."
            );
        }

        byte[] originalPdf = file.getBytes();

        byte[] redactedPdf =
                pdfRedactionService.redactPdfPreservingLayout(
                        originalPdf,
                        selectedValues
                );

        String outputFilename = buildOutputFilename(originalName);

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" + outputFilename + "\""
                )
                .header(
                        "X-Redacted-Count",
                        String.valueOf(selectedValues.size())
                )
                .header(
                        "X-Redaction-Method",
                        "Rasterized-Permanent-Redaction"
                )
                .body(redactedPdf);
    }

    private List<String> parseCommaSeparated(String input) {

        if (input == null || input.isBlank()) {
            return List.of();
        }

        return Arrays.stream(input.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .toList();
    }

    private String buildOutputFilename(String originalName) {

        if (originalName == null || originalName.isBlank()) {
            return "redacted-document.pdf";
        }

        int dotIndex = originalName.lastIndexOf('.');

        String baseName = dotIndex > 0
                ? originalName.substring(0, dotIndex)
                : originalName;

        return baseName + "-redacted.pdf";
    }
}
