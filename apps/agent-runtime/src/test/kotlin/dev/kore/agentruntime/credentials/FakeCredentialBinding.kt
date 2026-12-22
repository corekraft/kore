package dev.kore.agentruntime.credentials

class FakeCredentialBinding : CredentialBinding {
    private val bindings = mutableMapOf<String, BindRequest>()

    override fun bind(request: BindRequest) {
        bindings[request.workerIdentityId] = request
    }

    override fun unbind(workerIdentityId: String) {
        bindings.remove(workerIdentityId)
    }

    fun bindingOf(workerIdentityId: String): BindRequest? = bindings[workerIdentityId]
}
