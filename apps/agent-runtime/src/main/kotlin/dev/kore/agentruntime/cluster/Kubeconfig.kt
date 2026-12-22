package dev.kore.agentruntime.cluster

import javax.net.ssl.SSLContext

class KubeconfigUnusable(path: String, reason: String) : RuntimeException("$path $reason")

class Kubeconfig(val server: String, val certificateAuthority: ByteArray, val token: String) {
    fun sslContext(): SSLContext = throw AssertionError("not implemented")

    companion object {
        fun read(path: String): Kubeconfig = throw AssertionError("not implemented")
    }
}
