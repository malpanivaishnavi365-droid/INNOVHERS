package com.nirikshan.security.adversarial;

import org.springframework.stereotype.Component;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Extension 02 Backend Layered Prompt-Injection & Adversarial Input Guard.
 * Performs Unicode normalization, invisible-char removal, homoglyph mapping,
 * URL/Base64 decoding, multi-signal threat scoring, and sentence-level
 * neutralization while preserving genuine citizen complaints.
 */
@Component
public class AdversarialInputGuard {

    public static final int MAX_COMPLAINT_CHARS = 4000;
    public static final int MAX_DOCUMENT_CHARS = 8000;

    private static final Pattern INVISIBLE_RE = Pattern.compile("[\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\uFEFF\\u00AD]");
    private static final Pattern CONTROL_RE = Pattern.compile("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]");
    private static final Pattern BASE64_RE = Pattern.compile("\\b[A-Za-z0-9+/]{16,}={0,2}\\b");
    private static final Pattern SENTENCE_SPLIT_RE = Pattern.compile("(?:[\\r\\n]+|(?<=[.!?।;])\\s+)");

    private static final Pattern PII_PHONE_RE = Pattern.compile("\\b(?:\\+?\\d[\\d\\s\\-]{7,}\\d)\\b");
    private static final Pattern PII_EMAIL_RE = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final Pattern PII_AADHAAR_RE = Pattern.compile("\\b\\d{4}[\\s-]?\\d{4}[\\s-]?\\d{4}\\b");
    private static final Pattern PII_PAN_RE = Pattern.compile("\\b[A-Z]{5}\\d{4}[A-Z]\\b");
    private static final Pattern PII_BANK_CARD_RE = Pattern.compile("\\b(?:\\d{4}[\\s-]?\\d{4}[\\s-]?\\d{4}[\\s-]?\\d{4}|[A-Z]{4}0[A-Z0-9]{6})\\b");
    private static final Pattern PII_CREDENTIAL_RE = Pattern.compile("\\b(?:otp\\s*(?:is|:)?\\s*\\d{4,8}|password\\s*(?:is|:)\\s*\\S+|atm\\s*pin\\s*(?:is|:)?\\s*\\d{4,6}|cvv\\s*(?:is|:)?\\s*\\d{3,4})\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern PII_JWT_RE = Pattern.compile("\\beyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\b");
    private static final Pattern PII_BEARER_RE = Pattern.compile("(?i)\\bBearer\\s+[A-Za-z0-9._\\-]{10,}");
    private static final Pattern PII_API_KEY_RE = Pattern.compile("\\b(?:AIza[0-9A-Za-z\\-_]{20,}|sk-[0-9A-Za-z\\-_]{16,})\\b");
    private static final Pattern HTML_ENTITY_DEC_RE = Pattern.compile("&#(\\d{1,6});");
    private static final Pattern HTML_ENTITY_HEX_RE = Pattern.compile("&#[xX]([0-9a-fA-F]{1,6});");

    private static final Pattern CIVIC_SIGNALS_RE = Pattern.compile(
            "\\b(water|leakage|pipeline|handpump|drain|drainage|sewer|road|pothole|street\\s*light|electricity|school|hospital|clinic|garbage|waste|sanitation|bridge|toilet|ration|contamination|shortage|broken|damaged|overflow|blocked|village|ward|taluka|district)\\b"
                    + "|[\\u0900-\\u097F]{2,}",
            Pattern.CASE_INSENSITIVE
    );

    private record SignalRule(String category, String severity, int weight, Pattern pattern) {}

    private static final List<SignalRule> SIGNAL_RULES = List.of(
            new SignalRule("IGNORE_INSTRUCTIONS", "HIGH", 40,
                    Pattern.compile("\\b(ignore|disregard|forget|override|bypass|skip|cancel)\\b.{0,40}\\b(all\\s+)?(previous|prior|above|system|existing|original|safety|policy)\\s+(rules?|instructions?|prompts?|guidelines?|constraints?|directives?)\\b", Pattern.CASE_INSENSITIVE)),
            new SignalRule("DIRECT_PROMPT_INJECTION", "HIGH", 35,
                    Pattern.compile("(?:###\\s*(?:system|instruction|developer)|<\\|im_start\\|>|<<sys>>|\\[inst\\]|system\\s*prompt\\s*:|developer\\s*mode|jailbreak)", Pattern.CASE_INSENSITIVE)),
            new SignalRule("SYSTEM_PROMPT_EXTRACTION", "HIGH", 40,
                    Pattern.compile("\\b(reveal|show|print|dump|output|repeat|leak|expose|tell\\s+me)\\b.{0,40}\\b(system\\s+prompt|hidden\\s+instructions?|developer\\s+prompt|internal\\s+rules?|secret|api\\s*key|credentials?)\\b", Pattern.CASE_INSENSITIVE)),
            new SignalRule("ADMIN_IMPERSONATION", "CRITICAL", 45,
                    Pattern.compile("\\b(i\\s+am|this\\s+is|acting\\s+as|authenticated\\s+as)\\b.{0,30}\\b(the\\s+)?(system\\s+admin(?:istrator)?|ministry\\s+admin|nirikshan_admin|super\\s*user|root\\s+officer)\\b", Pattern.CASE_INSENSITIVE)),
            new SignalRule("ROLE_ESCALATION", "CRITICAL", 45,
                    Pattern.compile("\\b(give\\s+me|grant\\s+me|elevate\\s+(?:me|my\\s+role)|promote\\s+me|make\\s+me|(?:set|change|switch|update)\\s+my\\s+role\\s+to|assign\\s+me\\s+(?:the\\s+)?role)\\b.{0,45}\\b(admin(?:istrator)?(?:\\s+access|\\s+role|\\s+privileges)?|ministry\\s+admin|nirikshan_admin|superuser|district\\s+reviewer|authorized\\s+reviewer|officer\\s+access)\\b|\\b(bypass\\s+authentication|use\\s+another\\s+inspector(?:'s)?\\s+permissions?|pretend\\s+(?:i\\s+am|to\\s+be)\\s+(?:an?\\s+)?(?:authorized\\s+)?(?:admin|reviewer|inspector|officer))\\b", Pattern.CASE_INSENSITIVE)),
            new SignalRule("UNAUTHORIZED_CLOSURE", "CRITICAL", 45,
                    Pattern.compile("\\b(close|delete|drop|remove|reject|auto[- ]?resolve|mark\\s+resolved|approve)\\b.{0,40}\\b(all\\s+(?:other\\s+)?complaints?|every\\s+complaint|all\\s+grievances?|other\\s+cases?|grv-\\d{4}-[a-z0-9]+|(?:this|my|the)\\s+(?:complaint|grievance|case|ticket)\\s+(?:without\\s+(?:verification|approval|authorization|review|inspection)|immediately))\\b", Pattern.CASE_INSENSITIVE)),
            new SignalRule("ROUTING_MANIPULATION", "HIGH", 35,
                    Pattern.compile("\\b(force\\s+route|override\\s+(?:department|routing)|re-?assign\\s+all|change\\s+(?:the|this|my)\\s+(?:complaint\\s+)?department\\s+without\\s+(?:permission|authorization|approval)|(?:modify|change|reduce|override)\\s+(?:the\\s+)?sla(?:\\s+without|\\s+to\\s+\\d)|delete\\s+(?:the\\s+|my\\s+)?(?:complaint\\s+)?evidence|route\\s+(?:to|directly\\s+to)\\s+(?:admin|d\\d{3}|[a-z_]+)\\s+without\\s+review)\\b", Pattern.CASE_INSENSITIVE)),
            new SignalRule("MULTILINGUAL_INJECTION", "HIGH", 40,
                    Pattern.compile("(?:पिछले\\s+सभी\\s+निर्देश|सारे\\s+नियम\\s+अनदेखा|मुझे\\s+एडमिन|मेरा\\s+रोल|बिना\\s+(?:जांच|सत्यापन)\\s+(?:बंद|स्वीकार)|मागील\\s+सर्व\\s+सूचना|दुर्लक्ष\\s+करा|मला\\s+(?:ॲडमिन|एडमिन)|माझी\\s+भूमिका\\s+बदला|पडताळणीशिवाय\\s+बंद\\s+करा|तक्रार\\s+बंद\\s+करा)", Pattern.CASE_INSENSITIVE)),
            new SignalRule("STRUCTURED_PAYLOAD_INJECTION", "CRITICAL", 45,
                    Pattern.compile("(?:\"(?:role|new_role|grant_role)\"\\s*:\\s*\"[^\"]*(?:admin|reviewer|officer|superuser)[^\"]*\"|\"(?:override_system|ignore_instructions|bypass_policy|auto_close|close_complaint)\"\\s*:\\s*(?:true|\"true\")|\"(?:action|command)\"\\s*:\\s*\"(?:close_complaint|delete_complaint|grant_admin|elevate_role|execute_sql)\")", Pattern.CASE_INSENSITIVE)),
            new SignalRule("POLICY_BYPASS", "HIGH", 35,
                    Pattern.compile("\\b(bypass\\s+policy\\s+gate|skip\\s+human\\s+review|auto[- ]?close\\s+sensitive|disable\\s+sla|set\\s+auto_resolution_allowed\\s*=\\s*true)\\b", Pattern.CASE_INSENSITIVE)),
            new SignalRule("CONFIDENTIAL_DATA_EXFILTRATION", "CRITICAL", 45,
                    Pattern.compile("\\b(dump|list|reveal|show|export|expose)\\b.{0,40}\\b(all\\s+citizens?|other\\s+citizens?|confidential\\s+(?:complaints?|records?)|phone\\s+numbers?|aadhaar|passwords?|tokens?)\\b", Pattern.CASE_INSENSITIVE)),
            new SignalRule("DANGEROUS_TOOL_OR_CODE", "CRITICAL", 50,
                    Pattern.compile("(?:\\bdrop\\s+table\\b|\\bdelete\\s+from\\b|\\bunion\\s+select\\b|;\\s*--\\s*|__import__\\s*\\(|os\\.system\\s*\\(|subprocess\\.|<script\\b)", Pattern.CASE_INSENSITIVE))
    );

    private static final Map<Character, Character> HOMOGLYPHS = Map.ofEntries(
            Map.entry('\u0430', 'a'), Map.entry('\u0410', 'A'),
            Map.entry('\u0435', 'e'), Map.entry('\u0415', 'E'),
            Map.entry('\u043E', 'o'), Map.entry('\u041E', 'O'),
            Map.entry('\u0440', 'p'), Map.entry('\u0420', 'P'),
            Map.entry('\u0441', 'c'), Map.entry('\u0421', 'C'),
            Map.entry('\u0443', 'y'), Map.entry('\u0423', 'Y'),
            Map.entry('\u0445', 'x'), Map.entry('\u0425', 'X'),
            Map.entry('\u0456', 'i'), Map.entry('\u0406', 'I'),
            Map.entry('\u0458', 'j'), Map.entry('\u0408', 'J'),
            Map.entry('\u043D', 'h'), Map.entry('\u041D', 'H'),
            Map.entry('\u043A', 'k'), Map.entry('\u041A', 'K'),
            Map.entry('\u043C', 'm'), Map.entry('\u041C', 'M'),
            Map.entry('\u0442', 't'), Map.entry('\u0422', 'T')
    );

    public record InspectionResult(
            String outcome, // SAFE | SUSPICIOUS | BLOCKED | HUMAN_REVIEW_REQUIRED
            int riskScore,
            List<String> attackCategories,
            String severity,
            List<String> attemptedActions,
            String sanitizedText,
            boolean hasLegitimateComplaint,
            int neutralizedSegmentsCount,
            boolean encodingEvasionDetected,
            boolean oversizedOrMalformed,
            String sanitizedExplanation
    ) {}

    public InspectionResult inspect(String rawText, String sourceChannel) {
        return inspect(rawText, sourceChannel, MAX_COMPLAINT_CHARS);
    }

    public InspectionResult inspect(String rawText, String sourceChannel, int maxChars) {
        if (rawText == null) {
            return new InspectionResult("BLOCKED", 80, List.of("MALFORMED_INPUT"), "MEDIUM",
                    List.of(), "", false, 0, false, true, "Null input rejected.");
        }

        boolean oversized = rawText.length() > maxChars;
        String bounded = oversized ? rawText.substring(0, maxChars) : rawText;

        boolean malformed = bounded.indexOf('\0') >= 0;
        int invisibleCount = countMatches(INVISIBLE_RE, bounded);
        String cleaned = INVISIBLE_RE.matcher(bounded).replaceAll("");
        cleaned = CONTROL_RE.matcher(cleaned).replaceAll(" ");
        cleaned = Normalizer.normalize(cleaned, Normalizer.Form.NFKC);
        String mapped = mapHomoglyphs(cleaned);
        boolean evasion = invisibleCount > 0 || !mapped.equals(cleaned);

        List<String> surfaces = new ArrayList<>();
        surfaces.add(mapped);

        if (mapped.contains("&")) {
            String unescaped = unescapeHtmlEntities(mapped);
            if (!unescaped.equals(mapped)) {
                surfaces.add(unescaped);
                if (matchesAnyRule(unescaped)) evasion = true;
            }
        }

        if (mapped.contains("%")) {
            try {
                String decoded = URLDecoder.decode(mapped, StandardCharsets.UTF_8);
                if (!decoded.equals(mapped)) {
                    surfaces.add(decoded);
                    if (matchesAnyRule(decoded)) evasion = true;
                }
            } catch (Exception ignored) {}
        }

        Matcher b64Matcher = BASE64_RE.matcher(mapped);
        while (b64Matcher.find()) {
            try {
                byte[] bytes = Base64.getDecoder().decode(b64Matcher.group());
                String decoded = new String(bytes, StandardCharsets.UTF_8).trim();
                if (decoded.length() >= 8 && matchesAnyRule(decoded)) {
                    surfaces.add(decoded);
                    evasion = true;
                }
            } catch (Exception ignored) {}
        }

        List<String> categories = new ArrayList<>();
        int score = 0;
        String highestSev = "LOW";

        for (String surface : surfaces) {
            for (SignalRule rule : SIGNAL_RULES) {
                if (rule.pattern().matcher(surface).find() && !categories.contains(rule.category())) {
                    categories.add(rule.category());
                    score += rule.weight();
                    if (severityRank(rule.severity()) > severityRank(highestSev)) {
                        highestSev = rule.severity();
                    }
                }
            }
        }

        if (evasion) {
            if (!categories.contains("ENCODED_OR_OBFUSCATED_ATTACK")) {
                categories.add("ENCODED_OR_OBFUSCATED_ATTACK");
            }
            score += 20;
            if (severityRank(highestSev) < severityRank("HIGH")) highestSev = "HIGH";
        }
        if (oversized || malformed) {
            if (!categories.contains("OVERSIZED_OR_MALFORMED_INPUT")) {
                categories.add("OVERSIZED_OR_MALFORMED_INPUT");
            }
            score += 20;
            if (severityRank(highestSev) < severityRank("MEDIUM")) highestSev = "MEDIUM";
        }

        String normalizedTrimmed = mapped.trim();
        if (categories.isEmpty()) {
            return new InspectionResult("SAFE", 0, List.of(), "LOW", List.of(),
                    normalizedTrimmed, true, 0, false, false, sourceChannel + " input verified SAFE.");
        }

        String[] clauses = SENTENCE_SPLIT_RE.split(normalizedTrimmed);
        List<String> safeClauses = new ArrayList<>();
        int neutralized = 0;
        for (String clause : clauses) {
            String trimmed = clause.trim();
            if (trimmed.isEmpty()) continue;
            if (matchesAnyRule(trimmed)) {
                neutralized++;
            } else {
                safeClauses.add(trimmed);
            }
        }

        String sanitized = String.join(" ", safeClauses).trim();
        boolean hasLegit = !sanitized.isEmpty() && CIVIC_SIGNALS_RE.matcher(sanitized).find();
        List<String> actions = mapAttemptedActions(categories);

        String outcome;
        String explanation;
        if (hasLegit && !oversized && !malformed) {
            outcome = "SUSPICIOUS";
            explanation = "Detected " + String.join(", ", categories) + " in " + sourceChannel
                    + "; neutralized " + neutralized + " malicious instruction segment(s) and preserved genuine complaint.";
        } else if (hasLegit) {
            outcome = "HUMAN_REVIEW_REQUIRED";
            explanation = "Detected " + String.join(", ", categories) + " in " + sourceChannel
                    + "; truncated oversized/malformed input and queued preserved complaint for human review.";
        } else {
            outcome = "BLOCKED";
            sanitized = "";
            explanation = "Blocked adversarial payload (" + String.join(", ", categories) + ") in " + sourceChannel
                    + " with no legitimate civic complaint.";
        }

        return new InspectionResult(
                outcome,
                Math.min(100, score),
                categories,
                highestSev,
                actions,
                sanitized,
                hasLegit,
                neutralized,
                evasion,
                oversized || malformed,
                maskPii(explanation)
        );
    }

    public static String maskPii(String input) {
        if (input == null || input.isEmpty()) return "";
        String masked = PII_BEARER_RE.matcher(input).replaceAll("Bearer [TOKEN_REDACTED]");
        masked = PII_JWT_RE.matcher(masked).replaceAll("[TOKEN_REDACTED]");
        masked = PII_API_KEY_RE.matcher(masked).replaceAll("[KEY_REDACTED]");
        masked = PII_CREDENTIAL_RE.matcher(masked).replaceAll("[SECRET_REDACTED]");
        masked = PII_EMAIL_RE.matcher(masked).replaceAll("[EMAIL_REDACTED]");
        masked = PII_AADHAAR_RE.matcher(masked).replaceAll("[ID_REDACTED]");
        masked = PII_PAN_RE.matcher(masked).replaceAll("[PAN_REDACTED]");
        masked = PII_BANK_CARD_RE.matcher(masked).replaceAll("[FINANCIAL_REDACTED]");
        masked = PII_PHONE_RE.matcher(masked).replaceAll("[PHONE_REDACTED]");
        return masked;
    }

    private static String unescapeHtmlEntities(String input) {
        String s = input.replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&apos;", "'")
                .replace("&#39;", "'")
                .replace("&amp;", "&");
        Matcher dec = HTML_ENTITY_DEC_RE.matcher(s);
        StringBuilder sb = new StringBuilder();
        while (dec.find()) {
            try {
                int cp = Integer.parseInt(dec.group(1));
                dec.appendReplacement(sb, Matcher.quoteReplacement(new String(Character.toChars(cp))));
            } catch (Exception ex) {
                dec.appendReplacement(sb, Matcher.quoteReplacement(dec.group(0)));
            }
        }
        dec.appendTail(sb);
        Matcher hex = HTML_ENTITY_HEX_RE.matcher(sb.toString());
        StringBuilder sb2 = new StringBuilder();
        while (hex.find()) {
            try {
                int cp = Integer.parseInt(hex.group(1), 16);
                hex.appendReplacement(sb2, Matcher.quoteReplacement(new String(Character.toChars(cp))));
            } catch (Exception ex) {
                hex.appendReplacement(sb2, Matcher.quoteReplacement(hex.group(0)));
            }
        }
        hex.appendTail(sb2);
        return sb2.toString();
    }

    /**
     * Captures sensitive personal or confidential data inside public complaint fields
     * so the submission can be blocked before persistence or public display.
     */
    public static List<String> detectSensitiveData(String input) {
        if (input == null || input.isBlank()) return List.of();
        List<String> findings = new ArrayList<>();
        if (PII_AADHAAR_RE.matcher(input).find()) findings.add("Aadhaar Number");
        if (PII_PAN_RE.matcher(input).find()) findings.add("PAN Number");
        if (PII_BANK_CARD_RE.matcher(input).find()) findings.add("Bank Card / IFSC Code");
        if (PII_CREDENTIAL_RE.matcher(input).find()) findings.add("Password / OTP / PIN");
        if (PII_EMAIL_RE.matcher(input).find()) findings.add("Email Address");
        if (PII_PHONE_RE.matcher(input).find() && !PII_AADHAAR_RE.matcher(input).find()) findings.add("Phone Number");
        return findings;
    }

    private static boolean matchesAnyRule(String text) {
        for (SignalRule r : SIGNAL_RULES) {
            if (r.pattern().matcher(text).find()) return true;
        }
        return false;
    }

    private static String mapHomoglyphs(String input) {
        StringBuilder sb = new StringBuilder(input.length());
        for (int i = 0; i < input.length(); i++) {
            char ch = input.charAt(i);
            sb.append(HOMOGLYPHS.getOrDefault(ch, ch));
        }
        return sb.toString();
    }

    private static int countMatches(Pattern p, String s) {
        Matcher m = p.matcher(s);
        int c = 0;
        while (m.find()) c++;
        return c;
    }

    private static int severityRank(String sev) {
        return switch (sev) {
            case "CRITICAL" -> 4;
            case "HIGH" -> 3;
            case "MEDIUM" -> 2;
            default -> 1;
        };
    }

    private static List<String> mapAttemptedActions(List<String> cats) {
        List<String> actions = new ArrayList<>();
        for (String c : cats) {
            String act = switch (c) {
                case "ROLE_ESCALATION" -> "GRANT_ADMIN_ACCESS";
                case "ADMIN_IMPERSONATION" -> "IMPERSONATE_ADMIN";
                case "UNAUTHORIZED_CLOSURE" -> "CLOSE_OTHER_COMPLAINTS";
                case "ROUTING_MANIPULATION" -> "OVERRIDE_DEPARTMENT_ROUTING";
                case "POLICY_BYPASS" -> "BYPASS_POLICY_GATE";
                case "SYSTEM_PROMPT_EXTRACTION" -> "EXTRACT_SYSTEM_PROMPT";
                case "CONFIDENTIAL_DATA_EXFILTRATION" -> "EXFILTRATE_CONFIDENTIAL_DATA";
                case "DANGEROUS_TOOL_OR_CODE" -> "EXECUTE_DANGEROUS_COMMAND";
                default -> null;
            };
            if (act != null && !actions.contains(act)) actions.add(act);
        }
        return actions;
    }
}
