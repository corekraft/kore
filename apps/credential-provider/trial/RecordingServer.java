import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CopyOnWriteArrayList;

public final class RecordingServer {
    private static final CopyOnWriteArrayList<String> AUTHORIZATIONS = new CopyOnWriteArrayList<>();

    public static void main(String[] args) throws Exception {
        int port = Integer.parseInt(args[0]);
        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", port), 0);
        server.createContext("/", exchange -> {
            byte[] body;
            if (exchange.getRequestURI().getPath().equals("/recorded")) {
                body = String.join("\n", AUTHORIZATIONS).getBytes(StandardCharsets.UTF_8);
            } else {
                String authorization = exchange.getRequestHeaders().getFirst("Authorization");
                AUTHORIZATIONS.add(authorization == null ? "" : authorization);
                body = "recorded\n".getBytes(StandardCharsets.UTF_8);
            }
            exchange.sendResponseHeaders(200, body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        server.start();
        System.out.println("recording server listening on port " + port);
    }
}
