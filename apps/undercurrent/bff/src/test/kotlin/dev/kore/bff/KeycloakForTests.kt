package dev.kore.bff

import dev.kore.bff.flags.FlagStates
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.testcontainers.containers.GenericContainer
import org.testcontainers.containers.wait.strategy.Wait
import org.testcontainers.images.builder.Transferable
import org.testcontainers.utility.DockerImageName
import tools.jackson.databind.json.JsonMapper

internal object TestClock : Clock() {
    private var fixed: Instant? = null

    fun set(instant: Instant) {
        fixed = instant
    }

    fun reset() {
        fixed = null
    }

    override fun instant(): Instant = fixed ?: Instant.now()

    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this
}

internal class SessionEndOn {
    @Bean
    @Primary
    fun sessionEndFlags(): FlagStates =
        FlagStates(readStateFile = { """{"undercurrent.session-end":true}""" })

    @Bean @Primary fun testClock(): Clock = TestClock
}

internal class Person(
    val name: String,
    val password: String,
)

private class KeycloakContainer(image: DockerImageName) : GenericContainer<KeycloakContainer>(image)

internal object KeycloakForTests {
    private const val IMAGE =
        "quay.io/keycloak/keycloak:26.8.2@sha256:c68e286cacd87b942ac1939a0a1481461109d6acd3a57dc496969a319a76bbf0"
    private const val REALM = "platform"
    private const val CLIENT = "golden-path-undercurrent"
    private const val PORT = 8080
    private val START_TIMEOUT: Duration = Duration.ofMinutes(5)

    private val clientSecret = UUID.randomUUID().toString()
    private val adminPassword = UUID.randomUUID().toString()
    private val json = JsonMapper.builder().build()
    private val http = HttpClient.newHttpClient()

    private val container: KeycloakContainer by lazy {
        KeycloakContainer(DockerImageName.parse(IMAGE))
            .withExposedPorts(PORT)
            .withEnv("KC_BOOTSTRAP_ADMIN_USERNAME", "admin")
            .withEnv("KC_BOOTSTRAP_ADMIN_PASSWORD", adminPassword)
            .withCopyToContainer(
                Transferable.of(realm()),
                "/opt/keycloak/data/import/realm.json",
            )
            .withCommand("start-dev", "--import-realm")
            .waitingFor(
                Wait.forHttp("/realms/$REALM/.well-known/openid-configuration")
                    .forPort(PORT)
                    .withStartupTimeout(START_TIMEOUT)
            )
            .apply { start() }
    }

    private val root: String
        get() = "http://${container.host}:${container.getMappedPort(PORT)}"

    fun signinProperties(): List<String> =
        listOf(
            "GOLDEN_PATH_SIGNIN=true",
            "OIDC_ISSUER_URI=$root/realms/$REALM",
            "OIDC_CLIENT_ID=$CLIENT",
            "OIDC_CLIENT_SECRET=$clientSecret",
        )

    fun person(): Person {
        val person = Person("probe-${UUID.randomUUID()}", UUID.randomUUID().toString())
        admin(
            "POST",
            "",
            json.writeValueAsString(
                mapOf(
                    "username" to person.name,
                    "enabled" to true,
                    "email" to "${person.name}@example.com",
                    "emailVerified" to true,
                    "firstName" to "Probe",
                    "lastName" to "Probe",
                    "credentials" to
                        listOf(mapOf("type" to "password", "value" to person.password)),
                )
            ),
        )
        return person
    }

    fun disable(person: Person) {
        admin("PUT", "/${id(person)}", """{"enabled":false}""")
    }

    fun delete(person: Person) {
        admin("DELETE", "/${id(person)}", null)
    }

    fun tokensLast(lifetime: Duration) {
        admin("PUT", "", """{"accessTokenLifespan":${lifetime.seconds}}""", area = "")
    }

    private fun realm(): String =
        json.writeValueAsString(
            mapOf(
                "realm" to REALM,
                "enabled" to true,
                "sslRequired" to "none",
                "clients" to
                    listOf(
                        mapOf(
                            "clientId" to CLIENT,
                            "enabled" to true,
                            "secret" to clientSecret,
                            "redirectUris" to listOf("*"),
                            "standardFlowEnabled" to true,
                            "implicitFlowEnabled" to false,
                            "directAccessGrantsEnabled" to false,
                        )
                    ),
            )
        )

    private fun id(person: Person): String =
        json
            .readTree(admin("GET", "?exact=true&username=${person.name}", null))
            .get(0)
            .get("id")
            .asString()

    private fun adminToken(): String {
        val form =
            formBody(
                "grant_type" to "password",
                "client_id" to "admin-cli",
                "username" to "admin",
                "password" to adminPassword,
            )
        val request =
            HttpRequest.newBuilder(URI.create("$root/realms/master/protocol/openid-connect/token"))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form))
        return json.readTree(send(request.build())).get("access_token").asString()
    }

    private fun admin(
        method: String,
        path: String,
        body: String?,
        area: String = "/users",
    ): String {
        val publisher =
            body?.let { HttpRequest.BodyPublishers.ofString(it) }
                ?: HttpRequest.BodyPublishers.noBody()
        return send(
            HttpRequest.newBuilder(URI.create("$root/admin/realms/$REALM$area$path"))
                .header("Authorization", "Bearer ${adminToken()}")
                .header("Content-Type", "application/json")
                .method(method, publisher)
                .build()
        )
    }

    private fun send(request: HttpRequest): String {
        val response = http.send(request, HttpResponse.BodyHandlers.ofString())
        check(response.statusCode() < 300) {
            "the test Keycloak answered ${response.statusCode()} to ${request.method()} " +
                "${request.uri().path}: ${response.body()}"
        }
        return response.body()
    }
}

internal fun formBody(vararg fields: Pair<String, String>): String =
    fields.joinToString("&") { (name, value) ->
        "$name=${URLEncoder.encode(value, Charsets.UTF_8)}"
    }

internal class SignIn(
    val session: String?,
    val askedForPassword: Boolean,
)

internal class KeycloakBrowser {
    private val http = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build()
    private val cookies = mutableMapOf<String, String>()

    fun whoami(
        app: ConfigurableApplicationContext,
        session: String?,
    ): HttpResponse<String> = app.get("/api/whoami", session)

    fun authorizationAddress(app: ConfigurableApplicationContext): String =
        location(app.get("/oauth2/authorization/golden-path"))

    fun showsPasswordForm(address: String): Boolean = loginForm(visit(address)) != null

    fun signIn(
        app: ConfigurableApplicationContext,
        person: Person? = null,
    ): SignIn {
        val started = app.get("/oauth2/authorization/golden-path")
        var answer = visit(location(started))
        val form = loginForm(answer)
        if (form != null && person != null) {
            answer = visit(form, formBody("username" to person.name, "password" to person.password))
        }
        val callback = answer.headers().firstValue("Location").orElse(null)
        if (callback == null || !callback.contains("code=")) {
            return SignIn(session = null, askedForPassword = form != null)
        }
        val address = URI.create(callback)
        val completed = app.get("${address.rawPath}?${address.rawQuery}", sessionCookie(started))
        return SignIn(sessionCookie(completed), askedForPassword = form != null)
    }

    private fun location(response: HttpResponse<String>): String =
        response.headers().firstValue("Location").get()

    private fun sessionCookie(response: HttpResponse<String>): String =
        response
            .headers()
            .allValues("Set-Cookie")
            .single { it.startsWith("SESSION=") || it.startsWith("JSESSIONID=") }
            .substringBefore(";")

    private fun loginForm(response: HttpResponse<String>): String? =
        Regex("""<form id="kc-form-login"[^>]*action="([^"]+)"""")
            .find(response.body())
            ?.groupValues
            ?.get(1)
            ?.replace("&amp;", "&")

    private fun visit(
        address: String,
        form: String? = null,
    ): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create(address))
        if (cookies.isNotEmpty()) {
            request.header("Cookie", cookies.entries.joinToString("; ") { "${it.key}=${it.value}" })
        }
        if (form != null) {
            request
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form))
        }
        val response = http.send(request.build(), HttpResponse.BodyHandlers.ofString())
        for (header in response.headers().allValues("Set-Cookie")) {
            val (name, value) = header.substringBefore(";").split("=", limit = 2)
            if (value.isEmpty()) cookies.remove(name) else cookies[name] = value
        }
        return response
    }
}

internal fun KeycloakBrowser.signedInTo(
    app: ConfigurableApplicationContext,
    person: Person,
): String = checkNotNull(signIn(app, person).session) { "the test person could not sign in" }
