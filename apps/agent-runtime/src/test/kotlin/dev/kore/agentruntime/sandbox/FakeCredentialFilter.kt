package dev.kore.agentruntime.sandbox

object FakeCredentialFilter : CredentialFilter {
    override fun mask(content: ByteArray): ByteArray = content
}
