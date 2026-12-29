package com.nirikshan.citizen.service;

import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * Pure Java 21 image forensics extractor (zero external dependencies):
 * computes perceptual dHash (16-hex), multi-region cropSignature for cropped-copy
 * detection, blur gradient score, mean brightness, and image dimensions.
 */
@Component
public class ImageForensicsExtractor {

    public record ImageForensics(
            Integer width,
            Integer height,
            String perceptualHash,
            String cropSignature,
            Double blurScore,
            Double brightnessScore
    ) {}

    public ImageForensics extract(byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            return new ImageForensics(null, null, null, null, null, null);
        }
        try {
            BufferedImage img = ImageIO.read(new ByteArrayInputStream(bytes));
            if (img == null) {
                return new ImageForensics(null, null, null, null, null, null);
            }
            int w = img.getWidth();
            int h = img.getHeight();
            String fullHash = computeDHash(img);

            // Multi-region sub-hashes for cropped/modified copy detection
            List<String> subHashes = new ArrayList<>();
            if (w >= 20 && h >= 20) {
                subHashes.add(computeDHash(img.getSubimage((int) (w * 0.2), (int) (h * 0.2), Math.max(9, (int) (w * 0.6)), Math.max(8, (int) (h * 0.6)))));
                subHashes.add(computeDHash(img.getSubimage(0, 0, Math.max(9, (int) (w * 0.65)), Math.max(8, (int) (h * 0.65)))));
                subHashes.add(computeDHash(img.getSubimage((int) (w * 0.35), 0, Math.max(9, (int) (w * 0.65)), Math.max(8, (int) (h * 0.65)))));
                subHashes.add(computeDHash(img.getSubimage(0, (int) (h * 0.35), Math.max(9, (int) (w * 0.65)), Math.max(8, (int) (h * 0.65)))));
                subHashes.add(computeDHash(img.getSubimage((int) (w * 0.35), (int) (h * 0.35), Math.max(9, (int) (w * 0.65)), Math.max(8, (int) (h * 0.65)))));
            }
            String cropSig = String.join("|", subHashes);

            double[] quality = computeQualityMetrics(img);
            return new ImageForensics(w, h, fullHash, cropSig, quality[0], quality[1]);
        } catch (Exception ex) {
            return new ImageForensics(null, null, null, null, null, null);
        }
    }

    public static String computeDHash(BufferedImage src) {
        BufferedImage scaled = new BufferedImage(9, 8, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g = scaled.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.drawImage(src, 0, 0, 9, 8, null);
        g.dispose();

        long hash = 0L;
        int bit = 0;
        for (int y = 0; y < 8; y++) {
            for (int x = 0; x < 8; x++) {
                int left = scaled.getRaster().getSample(x, y, 0);
                int right = scaled.getRaster().getSample(x + 1, y, 0);
                if (left > right) {
                    hash |= (1L << bit);
                }
                bit++;
            }
        }
        return String.format("%016x", hash);
    }

    private static double[] computeQualityMetrics(BufferedImage img) {
        BufferedImage sample = new BufferedImage(64, 64, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g = sample.createGraphics();
        g.drawImage(img, 0, 0, 64, 64, null);
        g.dispose();

        double sumLum = 0.0;
        double sumGrad = 0.0;
        int count = 0;
        int gradCount = 0;
        for (int y = 0; y < 64; y++) {
            for (int x = 0; x < 64; x++) {
                int lum = sample.getRaster().getSample(x, y, 0);
                sumLum += lum;
                count++;
                if (x < 63 && y < 63) {
                    int right = sample.getRaster().getSample(x + 1, y, 0);
                    int down = sample.getRaster().getSample(x, y + 1, 0);
                    sumGrad += Math.abs(lum - right) + Math.abs(lum - down);
                    gradCount++;
                }
            }
        }
        double blurScore = gradCount > 0 ? sumGrad / gradCount : 0.0;
        double brightness = count > 0 ? sumLum / count : 0.0;
        return new double[]{Math.round(blurScore * 100.0) / 100.0, Math.round(brightness * 100.0) / 100.0};
    }

    public static Integer hammingDistance(String h1, String h2) {
        if (h1 == null || h2 == null || h1.length() != 16 || h2.length() != 16) return null;
        try {
            long v1 = Long.parseUnsignedLong(h1, 16);
            long v2 = Long.parseUnsignedLong(h2, 16);
            return Long.bitCount(v1 ^ v2);
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    public static Double haversineMeters(double lat1, double lon1, double lat2, double lon2) {
        if (lat1 < -90 || lat1 > 90 || lat2 < -90 || lat2 > 90 || lon1 < -180 || lon1 > 180 || lon2 < -180 || lon2 > 180) {
            return null;
        }
        double r = 6371000.0;
        double phi1 = Math.toRadians(lat1);
        double phi2 = Math.toRadians(lat2);
        double dPhi = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dPhi / 2.0) * Math.sin(dPhi / 2.0)
                + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLon / 2.0) * Math.sin(dLon / 2.0);
        return r * 2.0 * Math.atan2(Math.sqrt(a), Math.sqrt(1.0 - a));
    }
}
