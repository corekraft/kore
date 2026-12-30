package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.credentials.madeUpCredential
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.Arguments
import org.junit.jupiter.params.provider.MethodSource
import java.util.stream.Stream

private fun filler(n: Int): String = "Q7".repeat(n / 2)

private fun stars(n: Int): String = "*".repeat(n)

private fun randomString(length: Int): String {
    val alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
    val random = java.util.Random(7)
    return (1..length).map { alphabet[random.nextInt(alphabet.length)] }.joinToString("")
}

private fun jsonWebToken(): String = listOf("eyJ" + "hbGciOiJIUzI1NiJ9", filler(30), filler(30)).joinToString(".")

private fun masked(secret: String): Pair<String, String> = secret to stars(secret.length)

private fun line(label: String, secret: String): Pair<String, String> =
    "$label $secret" to "$label " + stars(secret.length)

private fun case(name: String, vararg pairs: Pair<String, String>): Arguments = Arguments.of(name, pairs.toList())

private val fieldNames = listOf("password", "DB_PASSWORD", "\"password\"")

private val separators = listOf("=", ": ", " ".repeat(10) + "=")

private val quoteStyles = listOf<Pair<String, (String) -> String>>(
    "double" to { value -> "\"$value\"" },
    "single" to { value -> "'$value'" },
    "unquoted" to { value -> value },
)

private val befores = listOf(
    "nothing" to "",
    "masked field" to "token=\"Qv3pQv3pQv3pQv3p\", ",
    "look-alike" to "password \"\" ",
)

private fun escapeLayer(text: String): String = text.replace("\"", "\\\"").replace("'", "\\'")

class TranscriptFilterTest {
    @ParameterizedTest(name = "{0}")
    @MethodSource("cases")
    fun `masks each case to its exact output`(name: String, pairs: List<Pair<String, String>>) {
        pairs.forEach { (input, expected) -> assertEquals(expected, TranscriptFilter.mask(input)) }
    }

    @Test
    fun `masks the secret of every field form, quote style, escaping and length, and keeps the field after it`() {
        val failures = mutableListOf<String>()
        for (name in fieldNames) for (separator in separators) for ((style, wrap) in quoteStyles)
            for (escaped in listOf(false, true)) for ((before, prefix) in befores) for (length in listOf(24, 300)) {
                val secret = "Zk9w".repeat(length / 4)
                val fragment = (name + separator + wrap(secret)).let { if (escaped) escapeLayer(it) else it }
                val output = TranscriptFilter.mask(prefix + fragment + "; user=bob")
                if ("Zk9w" in output || stars(length) !in output || !output.endsWith("user=bob")) {
                    val place = "$name, separator of ${separator.length}, $style, escaped=$escaped, $before, $length"
                    failures += "$place: $output"
                }
            }
        assertEquals(emptyList<String>(), failures)
    }

    companion object {
        @JvmStatic
        fun cases(): Stream<Arguments> {
            val key = madeUpCredential("api03")
            val token = jsonWebToken()
            val value = randomString(32)
            val head = filler(10)
            val tail = filler(10)
            val plainPairs = "ab\\\"".repeat(20000)
            val escapedPairs = "ab\\\\\\\"".repeat(20000)
            val apostrophes = "ab''".repeat(25000)
            val shellApostrophes = "ab'\\''".repeat(16666) + "wxyz"
            val githubToken = "ghp" + "_" + filler(36)
            val installationToken = "ghs" + "_" + filler(36)
            return Stream.of(
                case("masks a Claude API key", "ANTHROPIC_KEY=$key" to "ANTHROPIC_KEY=" + stars(key.length)),
                case(
                    "masks the key name of a Claude sign-in file",
                    "{\"claudeAiOauth\": {\"x\": 1}}" to "{\"" + stars(17) + "\"x\": 1}}",
                ),
                case(
                    "masks a Claude OAuth access token and refresh token",
                    "{\"accessToken\": \"" + filler(40) + "\"}" to "{\"accessToken\": \"" + stars(40) + "\"}",
                    "{\"refreshToken\": \"" + filler(40) + "\"}" to "{\"refreshToken\": \"" + stars(40) + "\"}",
                ),
                case("masks a JSON Web Token", "token=$token" to "token=" + stars(token.length)),
                case(
                    "masks a bearer token in an Authorization header",
                    "Authorization: Bearer " + filler(40) to "Authorization: Bearer " + stars(40),
                ),
                case(
                    "masks a basic credential in an Authorization header",
                    "Authorization: Basic " + filler(32) to "Authorization: Basic " + stars(32),
                ),
                case(
                    "masks each kind of GitHub token",
                    *listOf("ghp_", "gho_", "ghu_", "ghs_", "ghr_").map { line("token", it + filler(36)) }
                        .toTypedArray(),
                    line("token", "github_pat_" + filler(60)),
                ),
                case(
                    "masks a GitHub App installation token in a log line",
                    line("installation token", installationToken),
                ),
                case(
                    "masks an AWS access key ID",
                    *listOf("AKIA", "ASIA").map { line("key", it + filler(16)) }.toTypedArray(),
                ),
                case("masks a Google API key", line("key", "AIza" + filler(35))),
                case("masks a Slack token", line("slack", "xox" + "b-" + filler(30))),
                case(
                    "masks a Stripe live or test secret key",
                    *listOf("live", "test").map { masked("sk_${it}_" + filler(24)) }.toTypedArray(),
                ),
                case(
                    "masks a private key block",
                    masked("-----BEGIN RSA " + "PRIVATE KEY-----\n" + filler(64) + "\n-----END RSA " + "PRIVATE KEY-----"),
                ),
                case("masks an age secret identity", masked("AGE-SECRET-KEY-1" + filler(58))),
                case("masks the value of a Cookie header", "Cookie: session=" + filler(40) to "Cookie: " + stars(48)),
                case(
                    "masks the value of a Set-Cookie header",
                    "Set-Cookie: session=" + filler(40) to "Set-Cookie: " + stars(48),
                ),
                case(
                    "masks the password in a URL and keeps the host",
                    "https://user:" + filler(20) + "@example.invalid/x" to
                        "https://user:" + stars(20) + "@example.invalid/x",
                ),
                case(
                    "masks the value of a password assignment",
                    "PASSWORD=" + filler(20) to "PASSWORD=" + stars(20),
                ),
                case(
                    "masks the value of a token line in a kubeconfig",
                    "token: " + filler(40) to "token: " + stars(40),
                ),
                case("masks a service account token read from a token file", masked(token)),
                case(
                    "masks an unknown long random string beside token, key, password or secret",
                    "token: $value" to "token: " + stars(32),
                    "key=$value" to "key=" + stars(32),
                    "password $value" to "password " + stars(32),
                    "secret: $value" to "secret: " + stars(32),
                ),
                case(
                    "masks the value of an environment name that ends in a secret word",
                    *listOf("DB_PASSWORD", "API_KEY", "CLIENT_SECRET", "GITHUB_TOKEN", "AWS_SECRET_ACCESS_KEY")
                        .plus("PGPASSWORD")
                        .map { "$it=" + filler(20) to "$it=" + stars(20) }
                        .toTypedArray(),
                ),
                case(
                    "masks a quoted value after a password, token or secret word",
                    "PASSWORD=\"" + filler(20) + "\"" to "PASSWORD=\"" + stars(20) + "\"",
                    "token='" + filler(22) + "'" to "token='" + stars(22) + "'",
                    "secret: \"" + filler(24) + "\"" to "secret: \"" + stars(24) + "\"",
                ),
                case(
                    "masks the value of a quoted JSON or YAML key that names a secret",
                    "\"password\":\"" + filler(20) + "\"" to "\"password\":\"" + stars(20) + "\"",
                    "\"client_secret\": \"" + filler(22) + "\"" to "\"client_secret\": \"" + stars(22) + "\"",
                    "\"access_token\": \"" + filler(24) + "\"" to "\"access_token\": \"" + stars(24) + "\"",
                    "\"refresh_token\": \"" + filler(26) + "\"" to "\"refresh_token\": \"" + stars(26) + "\"",
                ),
                case(
                    "masks the password of a URL whose user name is empty",
                    "https://:" + filler(20) + "@example.invalid/x" to "https://:" + stars(20) + "@example.invalid/x",
                ),
                case(
                    "masks a quoted value that follows a token or password after a space",
                    "token \"" + filler(24) + "\"" to "token \"" + stars(24) + "\"",
                    "--password '" + filler(26) + "'" to "--password '" + stars(26) + "'",
                ),
                case(
                    "masks a password and its value escaped inside a JSON string",
                    "{\\\"password\\\":\\\"" + filler(20) + "\\\"}" to "{\\\"password\\\":\\\"" + stars(20) + "\\\"}",
                ),
                case(
                    "masks a quoted password that holds a backslash, plain and escaped inside a JSON string",
                    "PASSWORD=\"$head\\$tail\"" to "PASSWORD=\"" + stars(21) + "\"",
                    "{\\\"password\\\":\\\"$head\\\\$tail\\\"}" to "{\\\"password\\\":\\\"" + stars(22) + "\\\"}",
                ),
                case(
                    "masks a quoted value up to its real closing quote, when the value holds an escaped quote",
                    "{\"password\":\"abcd\\\"efghijkl\"}" to "{\"password\":\"" + stars(14) + "\"}",
                    "token='abcd\\'efghijkl'" to "token='" + stars(14) + "'",
                    "{\\\"password\\\":\\\"abcd\\\\\\\"efghijkl\\\"}" to "{\\\"password\\\":\\\"" + stars(16) + "\\\"}",
                ),
                case(
                    "masks a value after a passphrase or a credential word",
                    "passphrase=" + filler(20) to "passphrase=" + stars(20),
                    "credential: " + filler(22) to "credential: " + stars(22),
                ),
                case(
                    "masks a quoted value of 100000 characters, plain and escaped",
                    "PASSWORD=\"" + filler(100000) + "\"" to "PASSWORD=\"" + stars(100000) + "\"",
                    "{\\\"password\\\":\\\"" + filler(100000) + "\\\"}" to
                        "{\\\"password\\\":\\\"" + stars(100000) + "\\\"}",
                ),
                case(
                    "masks a quoted value with many escape pairs up to its closing quote",
                    "PASSWORD=\"$plainPairs\"" to "PASSWORD=\"" + stars(plainPairs.length) + "\"",
                    "{\\\"password\\\":\\\"$escapedPairs\\\"}" to
                        "{\\\"password\\\":\\\"" + stars(escapedPairs.length) + "\\\"}",
                ),
                case(
                    "keeps the fields after a plain JSON value as they are",
                    "{\"password\":\"abcd\\\"efghijkl\",\"user\":\"bob\"}" to
                        "{\"password\":\"" + stars(14) + "\",\"user\":\"bob\"}",
                ),
                case(
                    "keeps the fields after an escaped JSON value as they are",
                    "{\\\"password\\\":\\\"abcd\\\\\\\"efghijkl\\\",\\\"user\\\":\\\"bob\\\"}" to
                        "{\\\"password\\\":\\\"" + stars(16) + "\\\",\\\"user\\\":\\\"bob\\\"}",
                ),
                case(
                    "masks a single-quoted value with doubled apostrophes, and keeps the fields after it",
                    "password: 'abcd''efghijkl', user: 'bob'" to "password: '" + stars(14) + "', user: 'bob'",
                ),
                case(
                    "masks a single-quoted value with a shell-escaped apostrophe, and keeps the fields after it",
                    "PASSWORD='abcd'\\''efghijkl' user=bob" to "PASSWORD='" + stars(16) + "' user=bob",
                ),
                case(
                    "masks a single-quoted value with doubled apostrophes in escaped JSON, keeping the fields after it",
                    "{\\\"cmd\\\":\\\"PASSWORD='abcd''efghijkl'\\\",\\\"user\\\":\\\"bob\\\"}" to
                        "{\\\"cmd\\\":\\\"PASSWORD='" + stars(14) + "'\\\",\\\"user\\\":\\\"bob\\\"}",
                ),
                case(
                    "masks an escaped single-quoted value with doubled apostrophes, and keeps the fields after it",
                    "{\\\"cmd\\\":\\\"PASSWORD=\\'abcd\\'\\'efghijkl\\'\\\",\\\"user\\\":\\\"bob\\\"}" to
                        "{\\\"cmd\\\":\\\"PASSWORD=\\'" + stars(16) + "\\'\\\",\\\"user\\\":\\\"bob\\\"}",
                ),
                case(
                    "masks an escaped single-quoted value with a shell-escaped apostrophe, keeping the fields after it",
                    "PASSWORD=\\'abcd\\'\\\\\\'\\'efghijkl\\' user=bob" to "PASSWORD=\\'" + stars(20) + "\\' user=bob",
                ),
                case(
                    "masks a single-quoted value of 100000 characters with doubled apostrophes, plain and escaped JSON",
                    "password: '$apostrophes'" to "password: '" + stars(100000) + "'",
                    "{\\\"cmd\\\":\\\"PASSWORD='$apostrophes'\\\"}" to
                        "{\\\"cmd\\\":\\\"PASSWORD='" + stars(100000) + "'\\\"}",
                ),
                case(
                    "masks a single-quoted value of 100000 characters with shell-escaped apostrophes",
                    "PASSWORD='$shellApostrophes' user=bob" to "PASSWORD='" + stars(100000) + "' user=bob",
                ),
                case(
                    "masks an escaped single-quoted value of 100000 characters",
                    "PASSWORD=\\'" + filler(100000) + "\\'" to "PASSWORD=\\'" + stars(100000) + "\\'",
                ),
                case(
                    "masks a double-quoted value that holds apostrophes, and keeps the fields after it",
                    "password: \"ab'cd''ef\", user: \"bob\"" to "password: \"" + stars(9) + "\", user: \"bob\"",
                ),
                case(
                    "masks an unquoted value of 100000 characters, and keeps the fields after it",
                    "password=" + filler(100000) + ",user=bob" to "password=" + stars(100000) + ",user=bob",
                ),
                case(
                    "masks a double-quoted value after a look-alike opener, when a masked span hid a later opener",
                    "read -p password \"PASSWORD=\"hunter2\"" to
                        "read -p password \"" + stars(9) + "\"" + stars(7) + "\"",
                ),
                case(
                    "masks a single-quoted value after a look-alike opener, when a masked span hid a later opener",
                    "read -p password 'PASSWORD='hunter2'" to "read -p password '" + stars(9) + "'" + stars(7) + "'",
                ),
                case(
                    "masks a value after a secret word with ten spaces before its separator",
                    "PASSWORD          =\"hunter2\"; user=bob" to "PASSWORD          =\"" + stars(7) + "\"; user=bob",
                ),
                case(
                    "masks the password of a URL whose user name is longer than 64 characters",
                    "https://" + "u".repeat(70) + ":hunter2@h.invalid/x" to
                        "https://" + "u".repeat(70) + ":" + stars(7) + "@h.invalid/x",
                ),
                case(
                    "keeps the text around a masked form and its length",
                    "before $githubToken after" to "before " + stars(githubToken.length) + " after",
                ),
            )
        }
    }
}
