package dev.kore.sessionmapper;

import java.util.Optional;

public record SessionNameResult(Optional<String> name, Optional<String> problem) {

    public static SessionNameResult absent() {
        return new SessionNameResult(Optional.empty(), Optional.empty());
    }

    public static SessionNameResult valid(String name) {
        return new SessionNameResult(Optional.of(name), Optional.empty());
    }

    public static SessionNameResult invalid(String problem) {
        return new SessionNameResult(Optional.empty(), Optional.of(problem));
    }
}
