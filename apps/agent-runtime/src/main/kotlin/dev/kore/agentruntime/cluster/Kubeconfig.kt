package dev.kore.agentruntime.cluster

import java.io.ByteArrayInputStream
import java.io.IOException
import java.net.http.HttpClient
import java.nio.file.Files
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import java.security.KeyStore
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.util.Base64
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import org.springframework.http.client.JdkClientHttpRequestFactory
import org.springframework.web.client.RestClient
import org.yaml.snakeyaml.LoaderOptions
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor
import org.yaml.snakeyaml.error.YAMLException

class KubeconfigUnusable(path: String, reason: String) :
    RuntimeException(
        "The kubeconfig file $path cannot be used: $reason. " +
            "Point agent-runtime.kubernetes.kubeconfig at a file with a server, " +
            "its certificate-authority-data and a token.",
    )

class Kubeconfig(
    private val path: String,
    val server: String,
    val certificateAuthority: ByteArray,
    val token: String,
) {
    override fun toString(): String = "Kubeconfig(path=$path, server=$server, token=[redacted])"

    fun sslContext(): SSLContext {
        val certificates =
            try {
                CertificateFactory.getInstance("X.509")
                    .generateCertificates(ByteArrayInputStream(certificateAuthority))
            } catch (_: CertificateException) {
                emptyList()
            }
        if (certificates.isEmpty()) throw KubeconfigUnusable(path, "certificate-authority-data holds no certificate")
        val store = KeyStore.getInstance(KeyStore.getDefaultType())
        store.load(null, null)
        certificates.forEachIndexed { index, certificate -> store.setCertificateEntry("cluster-$index", certificate) }
        val trust = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
        trust.init(store)
        return SSLContext.getInstance("TLS").apply { init(null, trust.trustManagers, null) }
    }

    fun api(): KubernetesApi {
        val client = HttpClient.newBuilder().sslContext(sslContext()).build()
        val builder = RestClient.builder().requestFactory(JdkClientHttpRequestFactory(client))
        return RestKubernetesApi(server, builder) { token }
    }

    companion object {
        fun read(path: String): Kubeconfig {
            val document = documentOf(path)

            fun entry(list: String, name: String, kind: String): Map<*, *> {
                val entries = document[list] as? List<*> ?: emptyList<Any>()
                val found = entries.filterIsInstance<Map<*, *>>().firstOrNull { it["name"] == name }
                return found?.get(kind) as? Map<*, *> ?: throw KubeconfigUnusable(path, "it has no $kind named $name")
            }

            fun text(from: Map<*, *>, field: String): String =
                (from[field] as? String)?.takeIf { it.isNotBlank() }
                    ?: throw KubeconfigUnusable(path, "it has no $field")

            val current = text(document, "current-context")
            val context = entry("contexts", current, "context")
            val cluster = entry("clusters", text(context, "cluster"), "cluster")
            val user = entry("users", text(context, "user"), "user")
            val server = text(cluster, "server")
            if (!server.startsWith("https://")) {
                throw KubeconfigUnusable(path, "the server does not start with https://")
            }
            val authority =
                try {
                    Base64.getDecoder().decode(text(cluster, "certificate-authority-data"))
                } catch (_: IllegalArgumentException) {
                    throw KubeconfigUnusable(path, "certificate-authority-data is not base64")
                }
            return Kubeconfig(path, server, authority, text(user, "token").trim())
        }

        private fun documentOf(path: String): Map<*, *> {
            val content =
                try {
                    Files.readString(Path.of(path))
                } catch (_: NoSuchFileException) {
                    throw KubeconfigUnusable(path, "the file does not exist")
                } catch (error: IOException) {
                    throw KubeconfigUnusable(path, "the read failed with ${error.javaClass.simpleName}")
                }
            val parsed =
                try {
                    Yaml(SafeConstructor(LoaderOptions())).load<Any?>(content)
                } catch (_: YAMLException) {
                    throw KubeconfigUnusable(path, "it is not YAML")
                }
            return parsed as? Map<*, *> ?: throw KubeconfigUnusable(path, "it is not a kubeconfig")
        }
    }
}
