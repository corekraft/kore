package dev.kore.sessionmapper;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

final class SessionNameTest {

    @Test
    void returnsTheNameOfAValidSessionItem() {
        assertEquals(
                SessionNameResult.valid("demo-agent"),
                SessionName.parse("kore-session:demo-agent"));
    }

    @Test
    void returnsAbsentWhenNoItemStartsWithKoreSession() {
        assertEquals(
                SessionNameResult.absent(),
                SessionName.parse("openid profile"));
    }

    @Test
    void refusesANameWithAnUpperCaseLetter() {
        assertEquals(
                SessionNameResult.invalid(
                        "The session name may use only lowercase letters, digits and hyphens. Replace each other character with one of these."),
                SessionName.parse("kore-session:demoAgent"));
    }

    @Test
    void refusesANameThatStartsWithADigit() {
        assertEquals(
                SessionNameResult.invalid(
                        "The session name must start with a lowercase letter from a to z. Change its first character to a letter."),
                SessionName.parse("kore-session:1demo"));
    }

    @Test
    void refusesANameThatEndsWithAHyphen() {
        assertEquals(
                SessionNameResult.invalid(
                        "The session name must not end with a hyphen. Remove the last hyphen."),
                SessionName.parse("kore-session:demo-"));
    }

    @Test
    void refusesANameOf65Characters() {
        assertEquals(
                SessionNameResult.invalid(
                        "The session name is longer than 64 characters. Shorten it to 64 characters or fewer."),
                SessionName.parse("kore-session:" + "a".repeat(65)));
    }

    @Test
    void refusesAnEmptyName() {
        assertEquals(
                SessionNameResult.invalid(
                        "The session name is empty. Add a name after `kore-session:`, for example `kore-session:demo-agent`."),
                SessionName.parse("kore-session:"));
    }

    @Test
    void refusesTwoSessionItems() {
        assertEquals(
                SessionNameResult.invalid(
                        "The scope lists two session items. Keep one `kore-session:<name>` item and remove the other."),
                SessionName.parse("kore-session:first kore-session:second"));
    }

    @Test
    void findsTheSessionItemAmongOtherScopes() {
        assertEquals(
                SessionNameResult.valid("demo-agent"),
                SessionName.parse("openid kore-session:demo-agent profile"));
    }
}
