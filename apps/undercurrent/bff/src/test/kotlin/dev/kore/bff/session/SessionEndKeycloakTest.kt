package dev.kore.bff.session

import dev.kore.bff.KeycloakBrowser
import dev.kore.bff.KeycloakForTests
import dev.kore.bff.SessionEndOn
import dev.kore.bff.TestClock
import dev.kore.bff.signedInTo
import dev.kore.bff.startAppWith
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.delay
import org.springframework.context.ConfigurableApplicationContext

private val LIMIT: Duration = Duration.ofHours(8)
private const val BETWEEN_SIGN_INS_MILLIS = 5_000L

private fun replica(): ConfigurableApplicationContext =
    startAppWith(SessionEndOn::class.java, *KeycloakForTests.signinProperties().toTypedArray())

class SessionEndKeycloakTest :
    DescribeSpec({
        lateinit var app: ConfigurableApplicationContext

        beforeSpec { app = replica() }
        beforeEach { TestClock.reset() }
        afterSpec {
            TestClock.reset()
            app.close()
        }

        describe("the end of a session against the identity provider") {
            it("keeps the end of the first sign-in through a restart and a silent return") {
                val browser = KeycloakBrowser()
                val session = browser.signedInTo(app, KeycloakForTests.person())
                val firstSignInBy = Instant.now()
                app.close()
                delay(BETWEEN_SIGN_INS_MILLIS)
                app = replica()
                browser.whoami(app, session).statusCode() shouldBe 302

                val returned = browser.signIn(app)

                returned.askedForPassword shouldBe false
                browser.whoami(app, returned.session).statusCode() shouldBe 200
                TestClock.set(firstSignInBy.plus(LIMIT))
                browser.whoami(app, returned.session).statusCode() shouldBe 302
            }

            it("asks the identity provider to take the password again after eight hours") {
                val browser = KeycloakBrowser()
                browser.signedInTo(app, KeycloakForTests.person())

                val address = browser.authorizationAddress(app)

                address shouldContain "max_age=28740"
                delay(BETWEEN_SIGN_INS_MILLIS)
                browser.showsPasswordForm(address.replace("max_age=28740", "max_age=1")) shouldBe
                    true
                browser.showsPasswordForm(address) shouldBe false
            }

            for ((removal, remove) in
                mapOf(
                    "disabled" to KeycloakForTests::disable,
                    "deleted" to KeycloakForTests::delete,
                )) {
                it("gives a $removal person no new session when the old one ends") {
                    val person = KeycloakForTests.person()
                    val browser = KeycloakBrowser()
                    val session = browser.signedInTo(app, person)
                    remove(person)
                    TestClock.set(Instant.now().plus(LIMIT))
                    browser.whoami(app, session).statusCode() shouldBe 302

                    val returned = browser.signIn(app)
                    val withPassword = browser.signIn(app, person)

                    returned.session shouldBe null
                    returned.askedForPassword shouldBe true
                    withPassword.session shouldBe null
                }
            }
        }
    })
