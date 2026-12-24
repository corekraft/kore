import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.cert.CertificateException;
import java.security.cert.CertificateParsingException;
import java.security.cert.X509Certificate;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

public final class TrialClient {
    private static final List<String> PEER_NAMES = new ArrayList<>();
    private static final int DNS_NAME = 2;

    public static void main(String[] args) {
        if (args[0].equals("direct")) {
            direct(args[1]);
            return;
        }
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(args[0]))
            .timeout(Duration.ofSeconds(10))
            .GET();
        if (args.length > 1 && !args[1].isEmpty()) {
            builder.header("Authorization", args[1]);
        }
        if (args.length > 2 && !args[2].isEmpty()) {
            builder.header("Host", args[2]);
        }
        if (args.length > 4 && !args[3].isEmpty()) {
            builder.header(args[3], args[4]);
        }
        try {
            HttpResponse<Void> response = HttpClient.newHttpClient()
                .send(builder.build(), HttpResponse.BodyHandlers.discarding());
            System.out.println("status " + response.statusCode());
        } catch (Exception failure) {
            System.out.println("unreachable " + failure.getClass().getSimpleName());
        }
    }

    private static void direct(String target) {
        int colon = target.lastIndexOf(':');
        String host = target.substring(0, colon);
        int port = Integer.parseInt(target.substring(colon + 1));
        try {
            SSLContext context = SSLContext.getInstance("TLSv1.3");
            context.init(null, new TrustManager[] {new NamesRecorder()}, null);
            try (SSLSocket socket = (SSLSocket) context.getSocketFactory().createSocket()) {
                socket.setEnabledProtocols(new String[] {"TLSv1.3"});
                socket.connect(new InetSocketAddress(host, port), 5000);
                socket.setSoTimeout(5000);
                socket.startHandshake();
                int first = socket.getInputStream().read();
                if (first == -1) {
                    System.out.println("closed: the peer closed the connection after the handshake with no answer");
                } else {
                    System.out.println("accepted: the peer answered after the handshake, so it accepted a call with no client certificate");
                }
            }
        } catch (SSLException refused) {
            System.out.println("refused: " + refused.getMessage() + ", peer DNS names " + String.join(",", PEER_NAMES));
        } catch (IOException unreachable) {
            System.out.println("unreachable " + unreachable.getClass().getSimpleName());
        } catch (Exception failure) {
            System.out.println("unreachable " + failure.getClass().getSimpleName());
        }
    }

    private static final class NamesRecorder implements X509TrustManager {
        @Override
        public void checkClientTrusted(X509Certificate[] chain, String authType) {
        }

        @Override
        public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            try {
                var names = chain[0].getSubjectAlternativeNames();
                if (names == null) {
                    return;
                }
                for (List<?> entry : names) {
                    if ((Integer) entry.get(0) == DNS_NAME) {
                        PEER_NAMES.add((String) entry.get(1));
                    }
                }
            } catch (CertificateParsingException unreadable) {
                throw new CertificateException(unreadable);
            }
        }

        @Override
        public X509Certificate[] getAcceptedIssuers() {
            return new X509Certificate[0];
        }
    }
}
