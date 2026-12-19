package dev.kore.sessionmapper;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

public final class SessionName {

    private static final String PREFIX = "kore-session:";
    private static final int MAX_LENGTH = 64;
    private static final Pattern ALLOWED_CHARACTERS = Pattern.compile("[a-z0-9-]+");

    private static final String TWO_ITEMS =
            "The scope lists two session items. Keep one `kore-session:<name>` item and remove the other.";
    private static final String EMPTY =
            "The session name is empty. Add a name after `kore-session:`, for example `kore-session:demo-agent`.";
    private static final String TOO_LONG =
            "The session name is longer than 64 characters. Shorten it to 64 characters or fewer.";
    private static final String FIRST_CHARACTER =
            "The session name must start with a lowercase letter from a to z. Change its first character to a letter.";
    private static final String CHARACTERS =
            "The session name may use only lowercase letters, digits and hyphens. Replace each other character with one of these.";
    private static final String LAST_CHARACTER =
            "The session name must not end with a hyphen. Remove the last hyphen.";

    private SessionName() {
    }

    public static SessionNameResult parse(String scopeValue) {
        List<String> names = new ArrayList<>();
        for (String item : scopeValue.split(" ")) {
            if (item.startsWith(PREFIX)) {
                names.add(item.substring(PREFIX.length()));
            }
        }
        if (names.isEmpty()) {
            return SessionNameResult.absent();
        }
        if (names.size() > 1) {
            return SessionNameResult.invalid(TWO_ITEMS);
        }
        return check(names.get(0));
    }

    private static SessionNameResult check(String name) {
        if (name.isEmpty()) {
            return SessionNameResult.invalid(EMPTY);
        }
        if (name.length() > MAX_LENGTH) {
            return SessionNameResult.invalid(TOO_LONG);
        }
        if (name.charAt(0) < 'a' || name.charAt(0) > 'z') {
            return SessionNameResult.invalid(FIRST_CHARACTER);
        }
        if (!ALLOWED_CHARACTERS.matcher(name).matches()) {
            return SessionNameResult.invalid(CHARACTERS);
        }
        if (name.endsWith("-")) {
            return SessionNameResult.invalid(LAST_CHARACTER);
        }
        return SessionNameResult.valid(name);
    }
}
