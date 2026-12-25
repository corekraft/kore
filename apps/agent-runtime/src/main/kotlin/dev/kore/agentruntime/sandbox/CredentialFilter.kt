package dev.kore.agentruntime.sandbox

interface CredentialFilter {
    fun mask(content: ByteArray): ByteArray
}

object NoFilter : CredentialFilter {
    override fun mask(content: ByteArray): ByteArray = throw IllegalStateException(
        "No credential filter is wired in this service, so no record can be masked. " +
            "Wire a credential filter before a marked agent sandbox keeps records.",
    )
}
