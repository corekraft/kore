package dev.kore.agentruntime

import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.yaml.snakeyaml.Yaml

private val GRANTS_VALUES = """features:
  agent-runtime-grants: true
grants:
  baseUrl: https://grants.example
  caConfigMap: made-up-grants-ca
  caKey: ca.pem
  clientId: made-up-client
  suborg: acme
  realmCaConfigMap: kore-local-ca
  realmCaKey: ca.crt
  realmTokenUrl: https://realm.example/token
  scope: openid
  tokenAudience: https://keycloak.example/realms/platform
  grantsEgress:
    namespace: made-up-grants-ns
    podLabel: made-up-grants
    podPort: 9443
  realmEgress:
    namespace: made-up-realm-ns
    podLabel: made-up-realm
    podPort: 8444
"""

private val GRANTS_OFF_VALUES = GRANTS_VALUES.replace(
    "agent-runtime-grants: true",
    "agent-runtime-grants: false",
)

private fun withoutSetting(name: String): String =
    GRANTS_VALUES.lines().filterNot { it.trim().startsWith("$name:") }.joinToString("\n")

class WorkloadChartGrantsTest {
    private val command = listOf(
        "mise", "exec", "helm@4.3.1", "--",
        "helm", "template", "agent-runtime", "charts/workload", "--namespace", "agent-runtime",
    )
    private val golden = Path.of("src/test/resources/workload-chart-default.golden.yaml")

    @Test
    fun `renders no grants variable while the flag is off, and the same manifests as before`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_OFF_VALUES)

        assertEquals(0, result.exit, "helm failed: ${result.errors}")

        val env = deploymentEnv(result.output)

        val grantsEnv = env.filter { it.at("name").toString().startsWith("AGENTRUNTIME_GRANTS_") }

        assertTrue(grantsEnv.isEmpty(), "The render with the flag off still has grants variables: $grantsEnv")

        assertEquals(
            manifests(Files.readString(golden)),
            manifests(result.output),
            "The render with the flag off changed. Compare it with main's chart and keep the flag off render unchanged.",
        )
    }

    @Test
    fun `renders the Grants sign-in settings while the flag is on`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_VALUES)

        assertEquals(0, result.exit, "helm failed: ${result.errors}")

        val grantsEnv = deploymentEnv(result.output)
            .filter { it.at("name").toString().startsWith("AGENTRUNTIME_GRANTS_") }
            .map { it.at("name") to it.at("value") }

        assertEquals(
            listOf(
                "AGENTRUNTIME_GRANTS_BASEURL" to "https://grants.example",
                "AGENTRUNTIME_GRANTS_CAFILE" to "/var/run/secrets/grants-ca/ca.pem",
                "AGENTRUNTIME_GRANTS_CLIENTID" to "made-up-client",
                "AGENTRUNTIME_GRANTS_SUBORG" to "acme",
                "AGENTRUNTIME_GRANTS_REALMTOKENURL" to "https://realm.example/token",
                "AGENTRUNTIME_GRANTS_REALMCAFILE" to "/var/run/secrets/grants-realm-ca/ca.crt",
                "AGENTRUNTIME_GRANTS_TOKENFILE" to "/var/run/secrets/grants/token",
                "AGENTRUNTIME_GRANTS_SCOPE" to "openid",
            ),
            grantsEnv,
        )
    }

    @Test
    fun `renders the realm issuer as the audience of the projected ServiceAccount token`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_VALUES)

        assertEquals(0, result.exit, "helm failed: ${result.errors}")
        assertEquals("https://keycloak.example/realms/platform", projectedAudience(result.output, "grants"))
    }

    @Test
    fun `renders the Grants scope while it is set`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_VALUES)

        assertEquals(0, result.exit, "helm failed: ${result.errors}")

        val scope = deploymentEnv(result.output).single { it.at("name") == "AGENTRUNTIME_GRANTS_SCOPE" }

        assertEquals("openid", scope.at("value"))
    }

    @Test
    fun `renders no Grants scope variable while the scope is empty`(@TempDir folder: Path) {
        val result = render(folder, withoutSetting("scope"))

        assertEquals(0, result.exit, "helm failed: ${result.errors}")
        assertTrue(
            deploymentEnv(result.output).none { it.at("name") == "AGENTRUNTIME_GRANTS_SCOPE" },
            "helm rendered AGENTRUNTIME_GRANTS_SCOPE with an empty grants.scope.",
        )
    }

    @Test
    fun `refuses a token audience that is not the realm issuer, and says why`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_VALUES.replace(
            "tokenAudience: https://keycloak.example/realms/platform",
            "tokenAudience: grants",
        ))

        assertNotEquals(0, result.exit, "helm accepted grants as grants.tokenAudience")

        assertTrue(result.errors.contains("grants.tokenAudience is grants"), "helm failed without naming the token audience value.")
        assertTrue(result.errors.contains("Keycloak checks the projected ServiceAccount token against the realm issuer"), "helm failed without saying why the audience must be the realm issuer.")
        assertTrue(result.errors.contains("https://keycloak.example/realms/platform"), "helm failed without giving the realm issuer form.")
    }

    @Test
    fun `refuses a base address that does not start with https, naming the value and why`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_VALUES.replace(
            "baseUrl: https://grants.example",
            "baseUrl: http://grants.example",
        ))

        assertNotEquals(0, result.exit, "helm accepted a grants.baseUrl that does not start with https://")

        assertTrue(result.errors.contains("grants.baseUrl is http://grants.example"), "helm failed without naming the base address value.")
        assertTrue(result.errors.contains("grants.baseUrl must be an https address"), "helm failed without saying why the base address must start with https://.")
    }

    @Test
    fun `refuses a realm token address that does not start with https, naming the value and why`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_VALUES.replace(
            "realmTokenUrl: https://realm.example/token",
            "realmTokenUrl: http://realm.example/token",
        ))

        assertNotEquals(0, result.exit, "helm accepted a grants.realmTokenUrl that does not start with https://")

        assertTrue(result.errors.contains("grants.realmTokenUrl is http://realm.example/token"), "helm failed without naming the realm token address value.")
        assertTrue(result.errors.contains("grants.realmTokenUrl must be an https address"), "helm failed without saying why the realm token address must start with https://.")
    }

    @Test
    fun `refuses the flag on without a Grants egress namespace, naming the address it answers`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_VALUES.replace("    namespace: made-up-grants-ns\n", ""))

        assertNotEquals(0, result.exit, "helm accepted the flag on without grants.grantsEgress.namespace")

        assertTrue(result.errors.contains("the pods that answer the address of grants.baseUrl"), "helm failed without naming the address that grants.grantsEgress answers.")
        assertTrue(result.errors.contains("those are the gateway pods"), "helm failed without saying that through the gateway those are the gateway pods.")
    }

    @Test
    fun `refuses the flag on without a realm egress namespace, naming the address it answers`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_VALUES.replace("    namespace: made-up-realm-ns\n", ""))

        assertNotEquals(0, result.exit, "helm accepted the flag on without grants.realmEgress.namespace")

        assertTrue(result.errors.contains("the pods that answer the address of grants.realmTokenUrl"), "helm failed without naming the address that grants.realmEgress answers.")
        assertTrue(result.errors.contains("those are the gateway pods"), "helm failed without saying that through the gateway those are the gateway pods.")
    }

    @Test
    fun `refuses the flag on without a base address, naming the value`(@TempDir folder: Path) {
        val result = render(folder, withoutSetting("baseUrl"))

        assertNotEquals(0, result.exit, "helm accepted the flag on without grants.baseUrl")

        assertTrue(result.errors.contains("The feature agent-runtime-grants is on, and grants.baseUrl is empty."), "helm failed without naming grants.baseUrl.")

        assertTrue(result.errors.contains("Set grants.baseUrl to the base address of Grants in the values file of kore-agent-runtime, or keep the feature off."))
    }

    @Test
    fun `refuses the flag on without a suborg, naming the suborg setting and why`(@TempDir folder: Path) {
        val result = render(folder, withoutSetting("suborg"))

        assertNotEquals(0, result.exit, "helm accepted the flag on without grants.suborg")

        assertTrue(result.errors.contains("The feature agent-runtime-grants is on, and grants.suborg is empty."), "helm failed without naming grants.suborg.")
        assertTrue(result.errors.contains("A blank suborg would let the service start sandboxes in any suborg"), "helm failed without saying why the suborg must be set.")
    }

    @Test
    fun `refuses the flag on without a Grants CA ConfigMap, naming the value`(@TempDir folder: Path) {
        val result = render(folder, withoutSetting("caConfigMap"))

        assertNotEquals(0, result.exit, "helm accepted the flag on without grants.caConfigMap")

        assertTrue(result.errors.contains("The feature agent-runtime-grants is on, and grants.caConfigMap is empty."), "helm failed without naming grants.caConfigMap.")

        assertTrue(result.errors.contains("Set grants.caConfigMap to the name of the ConfigMap that holds the PEM file of the certificate authority of Grants in the values file of kore-agent-runtime, or keep the feature off."))

        assertFalse(result.output.contains("AGENTRUNTIME_GRANTS_"), "helm rendered grants variables: ${result.output}")
    }

    private data class Render(val exit: Int, val output: String, val errors: String)

    private fun render(folder: Path, valuesText: String): Render {
        val values = folder.resolve("values.yaml")

        Files.writeString(values, valuesText)

        val output = folder.resolve("render.yaml")

        val errors = folder.resolve("errors.txt")

        val helm = ProcessBuilder(command + listOf("--values", values.toString()))
            .redirectOutput(output.toFile())
            .redirectError(errors.toFile())
            .start()

        assertTrue(helm.waitFor(5, TimeUnit.MINUTES), "helm did not end in 5 minutes. Run the command by hand.")

        return Render(helm.exitValue(), Files.readString(output), Files.readString(errors))
    }

    private fun deploymentEnv(render: String): List<Map<*, *>> {
        val documents = Yaml().loadAll(render).mapNotNull { it as? Map<*, *> }

        val deployment = documents.single { it["kind"] == "Deployment" }

        val container = (deployment.at("spec", "template", "spec", "containers") as List<*>).single() as Map<*, *>

        return (container["env"] as List<*>).map { it as Map<*, *> }
    }

    private fun projectedAudience(render: String, volumeName: String): Any? {
        val documents = Yaml().loadAll(render).mapNotNull { it as? Map<*, *> }
        val deployment = documents.single { it["kind"] == "Deployment" }
        val volumes = deployment.at("spec", "template", "spec", "volumes") as List<*>
        val volume = volumes.map { it as Map<*, *> }.single { it["name"] == volumeName }
        val sources = volume.at("projected", "sources") as List<*>
        val source = sources.map { it as Map<*, *> }.single { it["serviceAccountToken"] != null }
        return source.at("serviceAccountToken", "audience")
    }

    private fun manifests(text: String): List<Any?> = Yaml().loadAll(text).toList()

    private fun Any?.at(vararg keys: String): Any? = keys.fold(this) { node, key -> (node as? Map<*, *>)?.get(key) }
}
