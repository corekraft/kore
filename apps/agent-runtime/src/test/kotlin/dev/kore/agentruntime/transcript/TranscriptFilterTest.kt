package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.credentials.madeUpCredential
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

private fun filler(n: Int): String = "Q7".repeat(n / 2)

private fun stars(n: Int): String = "*".repeat(n)

private fun randomString(length: Int): String {
    val alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
    val random = java.util.Random(7)
    return (1..length).map { alphabet[random.nextInt(alphabet.length)] }.joinToString("")
}

private fun jsonWebToken(): String = listOf("eyJ" + "hbGciOiJIUzI1NiJ9", filler(30), filler(30)).joinToString(".")

class TranscriptFilterTest {
    @Test
    fun `masks a Claude API key`() {
        val key = madeUpCredential("api03")

        assertEquals("ANTHROPIC_KEY=" + stars(key.length), TranscriptFilter.mask("ANTHROPIC_KEY=$key"))
    }

    @Test
    fun `masks the key name of a Claude sign-in file`() {
        assertEquals("{\"" + stars(17) + "\"x\": 1}}", TranscriptFilter.mask("{\"claudeAiOauth\": {\"x\": 1}}"))
    }

    @Test
    fun `masks a Claude OAuth access token and refresh token`() {
        val access = filler(40)
        val refresh = filler(40)

        assertEquals("{\"accessToken\": \"" + stars(40) + "\"}", TranscriptFilter.mask("{\"accessToken\": \"$access\"}"))
        assertEquals("{\"refreshToken\": \"" + stars(40) + "\"}", TranscriptFilter.mask("{\"refreshToken\": \"$refresh\"}"))
    }

    @Test
    fun `masks a JSON Web Token`() {
        val token = jsonWebToken()

        assertEquals("token=" + stars(token.length), TranscriptFilter.mask("token=$token"))
    }

    @Test
    fun `masks a bearer token in an Authorization header`() {
        assertEquals("Authorization: Bearer " + stars(40), TranscriptFilter.mask("Authorization: Bearer " + filler(40)))
    }

    @Test
    fun `masks a basic credential in an Authorization header`() {
        assertEquals("Authorization: Basic " + stars(32), TranscriptFilter.mask("Authorization: Basic " + filler(32)))
    }

    @Test
    fun `masks each kind of GitHub token`() {
        listOf("ghp_", "gho_", "ghu_", "ghs_", "ghr_").forEach { prefix ->
            val token = prefix + filler(36)

            assertEquals("token " + stars(token.length), TranscriptFilter.mask("token $token"))
        }
        val fineGrained = "github" + "_pat_" + filler(60)

        assertEquals("token " + stars(fineGrained.length), TranscriptFilter.mask("token $fineGrained"))
    }

    @Test
    fun `masks a GitHub App installation token in a log line`() {
        val token = "ghs" + "_" + filler(36)

        assertEquals("installation token " + stars(token.length), TranscriptFilter.mask("installation token $token"))
    }

    @Test
    fun `masks an AWS access key ID`() {
        listOf("AKIA", "ASIA").forEach { prefix ->
            val keyId = prefix + filler(16)

            assertEquals("key " + stars(keyId.length), TranscriptFilter.mask("key $keyId"))
        }
    }

    @Test
    fun `masks a Google API key`() {
        val key = "AIza" + filler(35)

        assertEquals("key " + stars(key.length), TranscriptFilter.mask("key $key"))
    }

    @Test
    fun `masks a Slack token`() {
        val token = "xox" + "b-" + filler(30)

        assertEquals("slack " + stars(token.length), TranscriptFilter.mask("slack $token"))
    }

    @Test
    fun `masks a Stripe live or test secret key`() {
        listOf("live", "test").forEach { mode ->
            val key = "sk_" + mode + "_" + filler(24)

            assertEquals(stars(key.length), TranscriptFilter.mask(key))
        }
    }

    @Test
    fun `masks a private key block`() {
        val block = "-----BEGIN RSA PRIVATE KEY-----\n" + filler(64) + "\n-----END RSA PRIVATE KEY-----"

        assertEquals(stars(block.length), TranscriptFilter.mask(block))
    }

    @Test
    fun `masks an age secret identity`() {
        val identity = "AGE-SECRET-KEY-1" + filler(58)

        assertEquals(stars(identity.length), TranscriptFilter.mask(identity))
    }

    @Test
    fun `masks the value of a Cookie header`() {
        assertEquals("Cookie: " + stars(48), TranscriptFilter.mask("Cookie: session=" + filler(40)))
    }

    @Test
    fun `masks the value of a Set-Cookie header`() {
        assertEquals("Set-Cookie: " + stars(48), TranscriptFilter.mask("Set-Cookie: session=" + filler(40)))
    }

    @Test
    fun `masks the password in a URL and keeps the host`() {
        val password = filler(20)

        assertEquals(
            "https://user:" + stars(20) + "@example.invalid/x",
            TranscriptFilter.mask("https://user:$password@example.invalid/x"),
        )
    }

    @Test
    fun `masks the value of a password assignment`() {
        assertEquals("PASSWORD=" + stars(20), TranscriptFilter.mask("PASSWORD=" + filler(20)))
    }

    @Test
    fun `masks the value of a token line in a kubeconfig`() {
        assertEquals("token: " + stars(40), TranscriptFilter.mask("token: " + filler(40)))
    }

    @Test
    fun `masks a service account token read from a token file`() {
        val token = jsonWebToken()

        assertEquals(stars(token.length), TranscriptFilter.mask(token))
    }

    @Test
    fun `masks an unknown long random string beside token, key, password or secret`() {
        val value = randomString(32)

        assertEquals("token: " + stars(32), TranscriptFilter.mask("token: $value"))
        assertEquals("key=" + stars(32), TranscriptFilter.mask("key=$value"))
        assertEquals("password " + stars(32), TranscriptFilter.mask("password $value"))
        assertEquals("secret: " + stars(32), TranscriptFilter.mask("secret: $value"))
    }

    @Test
    fun `masks the value of an environment name that ends in a secret word`() {
        val value = filler(20)

        listOf("DB_PASSWORD", "API_KEY", "CLIENT_SECRET", "GITHUB_TOKEN", "AWS_SECRET_ACCESS_KEY", "PGPASSWORD")
            .forEach { name -> assertEquals("$name=" + stars(20), TranscriptFilter.mask("$name=$value")) }
    }

    @Test
    fun `masks a quoted value after a password, token or secret word`() {
        assertEquals("PASSWORD=\"" + stars(20) + "\"", TranscriptFilter.mask("PASSWORD=\"" + filler(20) + "\""))
        assertEquals("token='" + stars(22) + "'", TranscriptFilter.mask("token='" + filler(22) + "'"))
        assertEquals("secret: \"" + stars(24) + "\"", TranscriptFilter.mask("secret: \"" + filler(24) + "\""))
    }

    @Test
    fun `masks the value of a quoted JSON or YAML key that names a secret`() {
        assertEquals("\"password\":\"" + stars(20) + "\"", TranscriptFilter.mask("\"password\":\"" + filler(20) + "\""))
        assertEquals(
            "\"client_secret\": \"" + stars(22) + "\"",
            TranscriptFilter.mask("\"client_secret\": \"" + filler(22) + "\""),
        )
        assertEquals(
            "\"access_token\": \"" + stars(24) + "\"",
            TranscriptFilter.mask("\"access_token\": \"" + filler(24) + "\""),
        )
        assertEquals(
            "\"refresh_token\": \"" + stars(26) + "\"",
            TranscriptFilter.mask("\"refresh_token\": \"" + filler(26) + "\""),
        )
    }

    @Test
    fun `masks the password of a URL whose user name is empty`() {
        assertEquals(
            "https://:" + stars(20) + "@example.invalid/x",
            TranscriptFilter.mask("https://:" + filler(20) + "@example.invalid/x"),
        )
    }

    @Test
    fun `masks a quoted value that follows a token or password after a space`() {
        assertEquals("token \"" + stars(24) + "\"", TranscriptFilter.mask("token \"" + filler(24) + "\""))
        assertEquals("--password '" + stars(26) + "'", TranscriptFilter.mask("--password '" + filler(26) + "'"))
    }

    @Test
    fun `masks a password and its value escaped inside a JSON string`() {
        assertEquals(
            "{\\\"password\\\":\\\"" + stars(20) + "\\\"}",
            TranscriptFilter.mask("{\\\"password\\\":\\\"" + filler(20) + "\\\"}"),
        )
    }

    @Test
    fun `masks a quoted password that holds a backslash, plain and escaped inside a JSON string`() {
        val head = filler(10)
        val tail = filler(10)

        assertEquals("PASSWORD=\"" + stars(21) + "\"", TranscriptFilter.mask("PASSWORD=\"$head\\$tail\""))
        assertEquals(
            "{\\\"password\\\":\\\"" + stars(22) + "\\\"}",
            TranscriptFilter.mask("{\\\"password\\\":\\\"$head\\\\$tail\\\"}"),
        )
    }

    @Test
    fun `masks a quoted value up to its real closing quote, when the value holds an escaped quote`() {
        assertEquals(
            "{\"password\":\"" + stars(14) + "\"}",
            TranscriptFilter.mask("{\"password\":\"abcd\\\"efghijkl\"}"),
        )
        assertEquals("token='" + stars(14) + "'", TranscriptFilter.mask("token='abcd\\'efghijkl'"))
        assertEquals(
            "{\\\"password\\\":\\\"" + stars(16) + "\\\"}",
            TranscriptFilter.mask("{\\\"password\\\":\\\"abcd\\\\\\\"efghijkl\\\"}"),
        )
    }

    @Test
    fun `masks a value after a passphrase or a credential word`() {
        assertEquals("passphrase=" + stars(20), TranscriptFilter.mask("passphrase=" + filler(20)))
        assertEquals("credential: " + stars(22), TranscriptFilter.mask("credential: " + filler(22)))
    }

    @Test
    fun `masks a quoted value of 100000 characters, plain and escaped`() {
        val value = filler(100000)

        assertEquals("PASSWORD=\"" + stars(100000) + "\"", TranscriptFilter.mask("PASSWORD=\"$value\""))
        assertEquals(
            "{\\\"password\\\":\\\"" + stars(100000) + "\\\"}",
            TranscriptFilter.mask("{\\\"password\\\":\\\"$value\\\"}"),
        )
    }

    @Test
    fun `masks a quoted value with many escape pairs up to its closing quote`() {
        val plainPairs = "ab\\\"".repeat(20000)
        val escapedPairs = "ab\\\\\\\"".repeat(20000)

        assertEquals("PASSWORD=\"" + stars(plainPairs.length) + "\"", TranscriptFilter.mask("PASSWORD=\"$plainPairs\""))
        assertEquals(
            "{\\\"password\\\":\\\"" + stars(escapedPairs.length) + "\\\"}",
            TranscriptFilter.mask("{\\\"password\\\":\\\"$escapedPairs\\\"}"),
        )
    }

    @Test
    fun `keeps the fields after a plain JSON value as they are`() {
        assertEquals(
            "{\"password\":\"" + stars(14) + "\",\"user\":\"bob\"}",
            TranscriptFilter.mask("{\"password\":\"abcd\\\"efghijkl\",\"user\":\"bob\"}"),
        )
    }

    @Test
    fun `keeps the fields after an escaped JSON value as they are`() {
        assertEquals(
            "{\\\"password\\\":\\\"" + stars(16) + "\\\",\\\"user\\\":\\\"bob\\\"}",
            TranscriptFilter.mask("{\\\"password\\\":\\\"abcd\\\\\\\"efghijkl\\\",\\\"user\\\":\\\"bob\\\"}"),
        )
    }

    @Test
    fun `masks a single-quoted value with doubled apostrophes, and keeps the fields after it`() {
        assertEquals(
            "password: '" + stars(14) + "', user: 'bob'",
            TranscriptFilter.mask("password: 'abcd''efghijkl', user: 'bob'"),
        )
    }

    @Test
    fun `masks a single-quoted value with a shell-escaped apostrophe, and keeps the fields after it`() {
        assertEquals(
            "PASSWORD='" + stars(16) + "' user=bob",
            TranscriptFilter.mask("PASSWORD='abcd'\\''efghijkl' user=bob"),
        )
    }

    @Test
    fun `masks a single-quoted value with doubled apostrophes inside escaped JSON, and keeps the fields after it`() {
        assertEquals(
            "{\\\"cmd\\\":\\\"PASSWORD='" + stars(14) + "'\\\",\\\"user\\\":\\\"bob\\\"}",
            TranscriptFilter.mask("{\\\"cmd\\\":\\\"PASSWORD='abcd''efghijkl'\\\",\\\"user\\\":\\\"bob\\\"}"),
        )
    }

    @Test
    fun `masks an escaped single-quoted value with doubled apostrophes, and keeps the fields after it`() {
        assertEquals(
            "{\\\"cmd\\\":\\\"PASSWORD=\\'" + stars(16) + "\\'\\\",\\\"user\\\":\\\"bob\\\"}",
            TranscriptFilter.mask("{\\\"cmd\\\":\\\"PASSWORD=\\'abcd\\'\\'efghijkl\\'\\\",\\\"user\\\":\\\"bob\\\"}"),
        )
    }

    @Test
    fun `masks an escaped single-quoted value with a shell-escaped apostrophe, and keeps the fields after it`() {
        assertEquals(
            "PASSWORD=\\'" + stars(20) + "\\' user=bob",
            TranscriptFilter.mask("PASSWORD=\\'abcd\\'\\\\\\'\\'efghijkl\\' user=bob"),
        )
    }

    @Test
    fun `masks a single-quoted value of 100000 characters with doubled apostrophes, plain and escaped JSON`() {
        val value = "ab''".repeat(25000)

        assertEquals("password: '" + stars(100000) + "'", TranscriptFilter.mask("password: '$value'"))
        assertEquals(
            "{\\\"cmd\\\":\\\"PASSWORD='" + stars(100000) + "'\\\"}",
            TranscriptFilter.mask("{\\\"cmd\\\":\\\"PASSWORD='$value'\\\"}"),
        )
    }

    @Test
    fun `masks a single-quoted value of 100000 characters with shell-escaped apostrophes`() {
        val value = "ab'\\''".repeat(16666) + "wxyz"

        assertEquals("PASSWORD='" + stars(100000) + "' user=bob", TranscriptFilter.mask("PASSWORD='$value' user=bob"))
    }

    @Test
    fun `masks an escaped single-quoted value of 100000 characters`() {
        val value = filler(100000)

        assertEquals("PASSWORD=\\'" + stars(100000) + "\\'", TranscriptFilter.mask("PASSWORD=\\'$value\\'"))
    }

    @Test
    fun `masks a double-quoted value that holds apostrophes, and keeps the fields after it`() {
        assertEquals(
            "password: \"" + stars(9) + "\", user: \"bob\"",
            TranscriptFilter.mask("password: \"ab'cd''ef\", user: \"bob\""),
        )
    }

    @Test
    fun `masks an unquoted value of 100000 characters, and keeps the fields after it`() {
        assertEquals(
            "password=" + stars(100000) + ",user=bob",
            TranscriptFilter.mask("password=" + filler(100000) + ",user=bob"),
        )
    }

    @Test
    fun `keeps the text around a masked form and its length`() {
        val token = "ghp" + "_" + filler(36)

        assertEquals("before " + stars(token.length) + " after", TranscriptFilter.mask("before $token after"))
    }
}
