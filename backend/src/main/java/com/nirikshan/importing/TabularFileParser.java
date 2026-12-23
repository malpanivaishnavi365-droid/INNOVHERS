package com.nirikshan.importing;

import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Dependency-free, XXE-hardened parser for CSV and XLSX tabular datasets.
 */
public final class TabularFileParser {

    public record ParsedTable(
            String fileFormat,
            String checksumSha256,
            List<String> headers,
            List<Map<String, String>> rows
    ) {}

    private TabularFileParser() {}

    public static ParsedTable parse(String filename, byte[] bytes) throws IOException {
        if (bytes == null || bytes.length == 0) {
            throw new IllegalArgumentException("Uploaded file is empty.");
        }
        String lower = filename != null ? filename.toLowerCase(Locale.ROOT) : "";
        String checksum = sha256Hex(bytes);

        if (lower.endsWith(".xlsx")) {
            return parseXlsx(bytes, checksum);
        }
        if (lower.endsWith(".csv") || lower.isBlank()) {
            return parseCsv(bytes, checksum);
        }
        throw new IllegalArgumentException("Unsupported file format. Only .csv and .xlsx are supported.");
    }

    public static String sha256Hex(byte[] bytes) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(bytes);
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static ParsedTable parseCsv(byte[] bytes, String checksum) {
        String content = new String(bytes, StandardCharsets.UTF_8);
        if (!content.isEmpty() && content.charAt(0) == '\uFEFF') {
            content = content.substring(1);
        }
        List<List<String>> grid = parseCsvLines(content);
        return buildTable("CSV", checksum, grid);
    }

    private static List<List<String>> parseCsvLines(String text) {
        List<List<String>> rows = new ArrayList<>();
        List<String> currentRow = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean inQuotes = false;

        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (inQuotes) {
                if (c == '"') {
                    if (i + 1 < text.length() && text.charAt(i + 1) == '"') {
                        field.append('"');
                        i++;
                    } else {
                        inQuotes = false;
                    }
                } else {
                    field.append(c);
                }
            } else {
                if (c == '"') {
                    inQuotes = true;
                } else if (c == ',') {
                    currentRow.add(field.toString().trim());
                    field.setLength(0);
                } else if (c == '\r' || c == '\n') {
                    if (c == '\r' && i + 1 < text.length() && text.charAt(i + 1) == '\n') {
                        i++;
                    }
                    currentRow.add(field.toString().trim());
                    field.setLength(0);
                    if (currentRow.stream().anyMatch(s -> !s.isEmpty())) {
                        rows.add(currentRow);
                    }
                    currentRow = new ArrayList<>();
                } else {
                    field.append(c);
                }
            }
        }
        currentRow.add(field.toString().trim());
        if (currentRow.stream().anyMatch(s -> !s.isEmpty())) {
            rows.add(currentRow);
        }
        return rows;
    }

    private static ParsedTable parseXlsx(byte[] bytes, String checksum) throws IOException {
        byte[] sharedStringsXml = null;
        byte[] firstSheetXml = null;
        String firstSheetName = null;

        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                String name = entry.getName();
                if ("xl/sharedStrings.xml".equals(name)) {
                    sharedStringsXml = zis.readAllBytes();
                } else if (name.startsWith("xl/worksheets/sheet") && name.endsWith(".xml")) {
                    if (firstSheetName == null || name.compareTo(firstSheetName) < 0) {
                        firstSheetName = name;
                        firstSheetXml = zis.readAllBytes();
                    }
                }
            }
        }

        if (firstSheetXml == null) {
            throw new IllegalArgumentException("Invalid XLSX archive: no worksheet XML found.");
        }

        List<String> sharedStrings = sharedStringsXml != null ? parseSharedStrings(sharedStringsXml) : List.of();
        List<List<String>> grid = parseSheetXml(firstSheetXml, sharedStrings);
        return buildTable("XLSX", checksum, grid);
    }

    private static List<String> parseSharedStrings(byte[] xmlBytes) throws IOException {
        Document doc = parseSafeXml(xmlBytes);
        NodeList siNodes = doc.getElementsByTagName("si");
        List<String> result = new ArrayList<>(siNodes.getLength());
        for (int i = 0; i < siNodes.getLength(); i++) {
            Element si = (Element) siNodes.item(i);
            NodeList tNodes = si.getElementsByTagName("t");
            StringBuilder sb = new StringBuilder();
            for (int j = 0; j < tNodes.getLength(); j++) {
                sb.append(tNodes.item(j).getTextContent());
            }
            result.add(sb.toString().trim());
        }
        return result;
    }

    private static List<List<String>> parseSheetXml(byte[] xmlBytes, List<String> sharedStrings) throws IOException {
        Document doc = parseSafeXml(xmlBytes);
        NodeList rowNodes = doc.getElementsByTagName("row");
        List<List<String>> grid = new ArrayList<>();

        for (int r = 0; r < rowNodes.getLength(); r++) {
            Element rowEl = (Element) rowNodes.item(r);
            NodeList cellNodes = rowEl.getElementsByTagName("c");
            Map<Integer, String> cellsByCol = new TreeMap<>();
            int maxCol = -1;

            for (int c = 0; c < cellNodes.getLength(); c++) {
                Element cell = (Element) cellNodes.item(c);
                String ref = cell.getAttribute("r");
                int colIdx = ref != null && !ref.isBlank() ? columnIndexFromRef(ref) : c;
                String type = cell.getAttribute("t");
                String value = extractCellValue(cell, type, sharedStrings);
                cellsByCol.put(colIdx, value);
                if (colIdx > maxCol) maxCol = colIdx;
            }

            if (maxCol >= 0) {
                List<String> rowList = new ArrayList<>(maxCol + 1);
                for (int col = 0; col <= maxCol; col++) {
                    rowList.add(cellsByCol.getOrDefault(col, ""));
                }
                if (rowList.stream().anyMatch(s -> !s.isEmpty())) {
                    grid.add(rowList);
                }
            }
        }
        return grid;
    }

    private static String extractCellValue(Element cell, String type, List<String> sharedStrings) {
        if ("inlineStr".equals(type)) {
            NodeList tNodes = cell.getElementsByTagName("t");
            return tNodes.getLength() > 0 ? tNodes.item(0).getTextContent().trim() : "";
        }
        NodeList vNodes = cell.getElementsByTagName("v");
        if (vNodes.getLength() == 0) {
            return "";
        }
        String raw = vNodes.item(0).getTextContent().trim();
        if ("s".equals(type) && !raw.isEmpty()) {
            try {
                int idx = Integer.parseInt(raw);
                if (idx >= 0 && idx < sharedStrings.size()) {
                    return sharedStrings.get(idx);
                }
            } catch (NumberFormatException ignored) {
                return raw;
            }
        }
        return raw;
    }

    private static int columnIndexFromRef(String ref) {
        int col = 0;
        for (int i = 0; i < ref.length(); i++) {
            char ch = ref.charAt(i);
            if (Character.isLetter(ch)) {
                col = col * 26 + (Character.toUpperCase(ch) - 'A' + 1);
            } else {
                break;
            }
        }
        return Math.max(0, col - 1);
    }

    private static Document parseSafeXml(byte[] xmlBytes) throws IOException {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            factory.setExpandEntityReferences(false);
            return factory.newDocumentBuilder().parse(new ByteArrayInputStream(xmlBytes));
        } catch (Exception e) {
            throw new IOException("Failed to parse XLSX XML safely: " + e.getMessage(), e);
        }
    }

    private static ParsedTable buildTable(String format, String checksum, List<List<String>> grid) {
        if (grid.isEmpty()) {
            throw new IllegalArgumentException("Uploaded tabular file contains no header or data rows.");
        }
        List<String> headers = grid.get(0).stream().map(String::trim).toList();
        List<Map<String, String>> dataRows = new ArrayList<>();
        for (int i = 1; i < grid.size(); i++) {
            List<String> values = grid.get(i);
            Map<String, String> row = new LinkedHashMap<>();
            for (int col = 0; col < headers.size(); col++) {
                String h = headers.get(col);
                if (!h.isBlank()) {
                    row.put(h, col < values.size() ? values.get(col) : "");
                }
            }
            dataRows.add(row);
        }
        return new ParsedTable(format, checksum, headers, dataRows);
    }
}
