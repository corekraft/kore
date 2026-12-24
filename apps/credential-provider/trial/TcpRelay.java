import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;

public final class TcpRelay {
    public static void main(String[] args) throws IOException {
        int listenPort = Integer.parseInt(args[0]);
        String targetHost = args[1];
        int targetPort = Integer.parseInt(args[2]);
        try (ServerSocket server = new ServerSocket()) {
            server.bind(new InetSocketAddress("0.0.0.0", listenPort));
            System.out.println("relay listening on port " + listenPort + " to " + targetHost + ":" + targetPort);
            while (true) {
                Socket client = server.accept();
                Thread thread = new Thread(() -> pump(client, targetHost, targetPort));
                thread.setDaemon(true);
                thread.start();
            }
        }
    }

    private static void pump(Socket client, String host, int port) {
        Socket upstream;
        try {
            upstream = new Socket(host, port);
        } catch (IOException failure) {
            close(client);
            return;
        }
        Thread back = new Thread(() -> copy(upstream, client));
        back.setDaemon(true);
        back.start();
        copy(client, upstream);
    }

    private static void copy(Socket from, Socket to) {
        try (InputStream in = from.getInputStream(); OutputStream out = to.getOutputStream()) {
            in.transferTo(out);
        } catch (IOException ended) {
        } finally {
            close(from);
            close(to);
        }
    }

    private static void close(Socket socket) {
        try {
            socket.close();
        } catch (IOException ignored) {
        }
    }
}
