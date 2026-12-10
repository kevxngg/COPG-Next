package com.kevxngg.copg.fetch;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;

/**
 * HTTPS downloader for the WebUI's online content updates, for phones without curl.
 *
 * Runs as root through app_process, so it needs no app and no permissions:
 *   CLASSPATH=.../runtime/fetch.dex app_process /system/bin com.kevxngg.copg.fetch.Fetch URL OUT MAX_BYTES
 *
 * Android's own HttpsURLConnection checks the server certificate against the
 * system's trusted CAs, the same way every app does. Only https URLs are accepted
 * and the final URL after redirects must still be https.
 *
 * OUT "-" prints the body to stdout once it is complete and within MAX_BYTES, so
 * no file is involved. Any other OUT must be in a root-only directory: the body
 * goes to a freshly created OUT.part (an existing file or link there is removed
 * first, never followed) and is moved over OUT only when complete.
 *
 * Exit codes: 0 ok, 1 network/TLS error, 2 HTTP status not 200, 3 too large,
 * 4 bad arguments or non-https URL.
 */
public final class Fetch {
    private Fetch() {}

    public static void main(String[] args) {
        System.exit(run(args));
    }

    static int run(String[] args) {
        if (args.length != 3) return fail(4, "usage: Fetch URL OUT MAX_BYTES");
        final long max;
        try { max = Long.parseLong(args[2]); } catch (NumberFormatException e) { return fail(4, "bad MAX_BYTES"); }
        if (max <= 0 || max > 64L * 1024 * 1024) return fail(4, "bad MAX_BYTES");
        if (!args[0].startsWith("https://")) return fail(4, "only https URLs");
        final boolean toStdout = "-".equals(args[1]);
        final Path out = toStdout ? null : Paths.get(args[1]);
        final Path part = toStdout ? null : Paths.get(args[1] + ".part");
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(args[0]).openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(20000);
            conn.setInstanceFollowRedirects(true);   // never follows https -> http
            conn.setUseCaches(false);
            conn.setRequestProperty("User-Agent", "COPG-Next");
            int status = conn.getResponseCode();
            if (!"https".equals(conn.getURL().getProtocol())) return fail(4, "redirected off https");
            if (status != 200) return fail(2, "HTTP " + status);
            long declared = conn.getContentLengthLong();
            if (declared > max) return fail(3, "too large");
            if (toStdout) {
                ByteArrayOutputStream body = new ByteArrayOutputStream();
                try (InputStream in = conn.getInputStream()) {
                    if (!copy(in, body, max)) return fail(3, "too large");
                }
                System.out.write(body.toByteArray());
                System.out.flush();
                return 0;
            }
            Files.deleteIfExists(part);               // removes a planted link, never follows it
            boolean ok;
            try (InputStream in = conn.getInputStream();
                 OutputStream os = Files.newOutputStream(part, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE)) {
                ok = copy(in, os, max);
            }
            if (!ok) { Files.deleteIfExists(part); return fail(3, "too large"); }
            Files.move(part, out, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            return 0;
        } catch (Exception e) {
            if (part != null) try { Files.deleteIfExists(part); } catch (Exception ignored) {}
            return fail(1, e.getClass().getSimpleName() + ": " + e.getMessage());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /** Copies at most max bytes; false when the body is larger. */
    private static boolean copy(InputStream in, OutputStream os, long max) throws java.io.IOException {
        byte[] buf = new byte[16384];
        long total = 0;
        for (int n; (n = in.read(buf)) != -1; ) {
            total += n;
            if (total > max) return false;
            os.write(buf, 0, n);
        }
        return true;
    }

    private static int fail(int code, String message) {
        System.err.println("fetch: " + message);
        return code;
    }
}
