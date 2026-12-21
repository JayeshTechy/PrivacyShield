
package com.privacyshield.controller;

import com.privacyshield.entity.AuditLog;
import com.privacyshield.entity.Scan;
import com.privacyshield.repository.AuditRepository;
import com.privacyshield.repository.ScanRepository;
import com.privacyshield.service.PdfRedactionService;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/pdf")
public class PdfController {

    private static final Map<String, Pattern> PATTERNS = Map.of(
            "EMAIL", Pattern.compile(
                    "[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}"
            ),
            "PHONE", Pattern.compile(
                    "(\\+91[-\\s]?)?[6-9]\\d{9}\\b"
            ),
            "AADHAAR", Pattern.compile(
                    "\\b\\d{4}[\\s-]\\d{4}[\\s-]\\d{4}\\b"
            ),
            "PAN", Pattern.compile(
                    "\\b[A-Z]{5}\\d{4}[A-Z]\\b"
            )
    );

    private final PdfRedactionService pdfRedactionService;
    private final ScanRepository scanRepository;
    private final AuditRepository auditRepository;

    public PdfController(
            PdfRedactionService pdfRedactionService,
            ScanRepository scanRepository,
            AuditRepository auditRepository
    ) {
        this.pdfRedactionService = pdfRedactionService;
        this.scanRepository = scanRepository;
        this.auditRepository = auditRepository;
    }

    // --------------------------------------------------
    // PDF REDACT AND EXPORT
    // --------------------------------------------------

    @PostMapping(
            value = "/redact-export",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    public ResponseEntity<byte[]> redactAndExportPdf(

            @RequestParam("file") MultipartFile file,

            @RequestParam(
                    value = "format",
                    defaultValue = "REDACTED"
            ) String format,

            @RequestParam(
                    value = "customKeywords",
                    required = false
            ) List<String> customKeywords

    ) throws IOException {

        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException(
                    "Please upload a PDF."
            );
        }

        String originalFileName = file.getOriginalFilename();

        if (originalFileName == null ||
                !originalFileName.toLowerCase().endsWith(".pdf")) {

            throw new IllegalArgumentException(
                    "Only PDF files are supported."
            );
        }

        byte[] originalPdf = file.getBytes();

        // Extract text from the original PDF.
        String originalText =
                pdfRedactionService.extractText(originalPdf);

        Map<String, Integer> counts = new LinkedHashMap<>();

        // Keep detected values unique while preserving order.
        Set<String> valuesToRedact = new LinkedHashSet<>();

        int totalFindings = 0;

        // Detect built-in sensitive information.
        for (Map.Entry<String, Pattern> entry : PATTERNS.entrySet()) {

            String category = entry.getKey();

            Matcher matcher =
                    entry.getValue().matcher(originalText);

            int count = 0;

            while (matcher.find()) {

                String detectedValue = matcher.group();

                valuesToRedact.add(detectedValue);

                count++;
            }

            counts.put(category, count);

            totalFindings += count;
        }

        // Detect custom keywords.
        int customKeywordCount = 0;

        if (customKeywords != null) {

            for (String keyword : customKeywords) {

                if (keyword == null || keyword.isBlank()) {
                    continue;
                }

                String cleanedKeyword = keyword.trim();

                Pattern keywordPattern = Pattern.compile(
                        Pattern.quote(cleanedKeyword),
                        Pattern.CASE_INSENSITIVE
                );

                Matcher matcher =
                        keywordPattern.matcher(originalText);

                while (matcher.find()) {

                    valuesToRedact.add(matcher.group());

                    customKeywordCount++;
                }
            }
        }

        counts.put("CUSTOM_KEYWORD", customKeywordCount);

        totalFindings += customKeywordCount;

        if (valuesToRedact.isEmpty()) {
            throw new IllegalArgumentException(
                    "No sensitive information was detected."
            );
        }

        // Redact the actual detected values from the original PDF.
        byte[] cleanPdf =
                pdfRedactionService.redactPdfPreservingLayout(
                        originalPdf,
                        new ArrayList<>(valuesToRedact)
                );

        // Save scan information.
        Scan scan = new Scan();

        scan.setFileName(originalFileName);
        scan.setFindingsCount(totalFindings);
        scan.setRiskScore(
                Math.min(100, totalFindings * 15)
        );

        scan.setRiskLevel(
                totalFindings >= 5
                        ? "HIGH"
                        : totalFindings >= 2
                        ? "MEDIUM"
                        : "LOW"
        );

        Scan saved = scanRepository.save(scan);

        // Save audit information.
        auditRepository.save(
                new AuditLog(
                        saved,
                        "PDF_REDACTED_EXPORT",
                        "Format: " + format +
                                ", Findings: " + counts
                )
        );

        String outputFileName =
                "redacted_" + originalFileName;

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" +
                                outputFileName + "\""
                )
                .header(
                        "X-Redacted-Count",
                        String.valueOf(valuesToRedact.size())
                )
                .header(
                        "X-Redaction-Method",
                        "Rasterized-Permanent-Redaction"
                )
                .body(cleanPdf);
    }

    // --------------------------------------------------
    // VERIFY PDF REDACTION
    // --------------------------------------------------

    @PostMapping(
            value = "/verify-redaction",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    public ResponseEntity<Map<String, Object>> verifyRedaction(

            @RequestParam("file") MultipartFile redactedPdf,

            @RequestParam("originalValues")
            List<String> originalValues

    ) throws IOException {

        if (redactedPdf == null || redactedPdf.isEmpty()) {
            throw new IllegalArgumentException(
                    "Please upload a redacted PDF."
            );
        }

        List<String> leaked =
                pdfRedactionService.findLeakedValues(
                        redactedPdf.getBytes(),
                        originalValues
                );

        Map<String, Object> result = new LinkedHashMap<>();

        result.put("safe", leaked.isEmpty());
        result.put("leakedCount", leaked.size());
        result.put("leakedValues", leaked);

        return ResponseEntity.ok(result);
    }

    // --------------------------------------------------
    // BATCH PDF SCAN
    // --------------------------------------------------

    @PostMapping(
            value = "/batch-scan",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    public ResponseEntity<List<Map<String, Object>>> batchScan(

            @RequestParam("files") MultipartFile[] files

    ) throws IOException {

        List<Map<String, Object>> reports =
                new ArrayList<>();

        for (MultipartFile file : files) {

            if (file == null || file.isEmpty()) {
                continue;
            }

            String text =
                    pdfRedactionService.extractText(file.getBytes());

            Map<String, Integer> counts =
                    new LinkedHashMap<>();

            int total = 0;

            for (Map.Entry<String, Pattern> entry :
                    PATTERNS.entrySet()) {

                Matcher matcher =
                        entry.getValue().matcher(text);

                int count = 0;

                while (matcher.find()) {
                    count++;
                }

                counts.put(entry.getKey(), count);

                total += count;
            }

            Map<String, Object> report =
                    new LinkedHashMap<>();

            report.put(
                    "fileName",
                    file.getOriginalFilename()
            );

            report.put("totalFindings", total);

            report.put("countsByCategory", counts);

            reports.add(report);
        }

        return ResponseEntity.ok(reports);
    }
}
