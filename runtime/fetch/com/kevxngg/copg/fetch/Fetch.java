package com.kevxngg.copg.fetch;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * HTTPS downloader for the WebUI's online content updates, for phones without curl.
 *
 * Runs as root through app_process, so it needs no app and no permissions:
 *   CLASSPATH=.../runtime/fetch.dex app_process /system/bin com.kevxngg.copg.fetch.Fetch URL OUT MAX_BYTES
 *
 * Android's own HttpsURLConnection checks the server certificate against the
 * system's trusted CAs, the same way every app does. Only https URLs are accepted
 * and the final URL after redirects must still be https. The body is written to
 * OUT.part and renamed to OUT only when complete and within MAX_BYTES.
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
        File out = new File(args[1]);
        File part = new File(args[1] + ".part");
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
            long total = 0;
            try (InputStream in = conn.getInputStream(); OutputStream os = new FileOutputStream(part)) {
                byte[] buf = new byte[16384];
                for (int n; (n = in.read(buf)) != -1; ) {
                    total += n;
                    if (total > max) { os.close(); part.delete(); return fail(3, "too large"); }
                    os.write(buf, 0, n);
                }
            }
            if (!part.renameTo(out)) { part.delete(); return fail(1, "cannot write " + out); }
            return 0;
        } catch (Exception e) {
            part.delete();
            return fail(1, e.getClass().getSimpleName() + ": " + e.getMessage());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static int fail(int code, String message) {
        System.err.println("fetch: " + message);
        return code;
    }
}
