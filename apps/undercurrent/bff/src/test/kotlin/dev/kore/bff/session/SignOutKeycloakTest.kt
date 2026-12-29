package dev.kore.bff.session

import dev.kore.bff.KeycloakBrowser
import dev.kore.bff.KeycloakForTests
import dev.kore.bff.SessionEndOn
import dev.kore.bff.TestClock
import dev.kore.bff.port
import dev.kore.bff.signedInTo
import dev.kore.bff.startAppWith
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import kotlinx.coroutines.delay
import org.springframework.context.ConfigurableApplicationContext
import tools.jackson.databind.json.JsonMapper

private fun ConfigurableApplicationContext.signOut(
    session: String,
    header: Pair<String, String>?,
): HttpResponse<String> {
    val request =
        HttpRequest.newBuilder(URI.create("http://localhost:${port()}/api/logout"))
            .header("Cookie", session)
            .POST(HttpRequest.BodyPublishers.noBody())
    if (header != null) request.header(header.first, header.second)
    return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString())
}

private fun KeycloakBrowser.csrfHeader(
    app: ConfigurableApplicationContext,
    session: String,
): Pair<String, String> {
    val csrf = JsonMapper.builder().build().readTree(whoami(app, session).body()).get("csrf")
    return csrf.get("header").asString() to csrf.get("token").asString()
}

class SignOutKeycloakTest :
    DescribeSpec({
        lateinit var app: ConfigurableApplicationContext

        beforeSpec {
            TestClock.reset()
            KeycloakForTests.tokensLast(Duration.ofSeconds(5))
            app =
                startAppWith(
                    SessionEndOn::class.java,
                    *KeycloakForTests.signinProperties().toTypedArray(),
                )
        }
        afterSpec {
            KeycloakForTests.tokensLast(Duration.ofMinutes(5))
            app.close()
        }

        describe("sign-out against the identity provider") {
            it(
                "ends the sign-in after the ID token expired, so the next visit asks for the password"
            ) {
                val browser = KeycloakBrowser()
                val session = browser.signedInTo(app, KeycloakForTests.person())
                val header = browser.csrfHeader(app, session)
                delay(7_000)

                val signedOut = app.signOut(session, header)

                signedOut.statusCode() shouldBe 204
                browser.whoami(app, session).statusCode() shouldBe 302
                val returned = browser.signIn(app)
                returned.session shouldBe null
                returned.askedForPassword shouldBe true
            }

            it("refuses a post with no token, so another page cannot sign a person out") {
                val browser = KeycloakBrowser()
                val session = browser.signedInTo(app, KeycloakForTests.person())

                val refused = app.signOut(session, header = null)

                refused.statusCode() shouldBe 403
                browser.whoami(app, session).statusCode() shouldBe 200
                browser.signIn(app).askedForPassword shouldBe false
            }

            it("keeps a newer sign-in when an old sign-out request arrives after it") {
                val browser = KeycloakBrowser()
                val person = KeycloakForTests.person()
                val older = browser.signedInTo(app, person)
                val olderHeader = browser.csrfHeader(app, older)
                app.signOut(older, olderHeader).statusCode() shouldBe 204
                val newer = browser.signedInTo(app, person)

                val replayed = app.signOut(older, olderHeader)

                replayed.statusCode() shouldNotBe 204
                browser.whoami(app, newer).statusCode() shouldBe 200
                browser.signIn(app).askedForPassword shouldBe false
            }
        }
    })
