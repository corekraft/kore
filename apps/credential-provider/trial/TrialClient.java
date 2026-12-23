import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

public final class TrialClient {
    public static void main(String[] args) {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(args[0]))
            .timeout(Duration.ofSeconds(10))
            .GET();
        if (args.length > 1 && !args[1].isEmpty()) {
            builder.header("Authorization", args[1]);
        }
        if (args.length > 2 && !args[2].isEmpty()) {
            builder.header("Host", args[2]);
        }
        try {
            HttpResponse<Void> response = HttpClient.newHttpClient()
                .send(builder.build(), HttpResponse.BodyHandlers.discarding());
            System.out.println("status " + response.statusCode());
        } catch (Exception failure) {
            System.out.println("unreachable " + failure.getClass().getSimpleName());
        }
    }
}
