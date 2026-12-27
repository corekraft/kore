package dev.kore.agentruntime.credentials

class FakeCredentialBinding : CredentialBinding {
    private val bindings = mutableMapOf<String, BindRequest>()

    private val unbound = mutableSetOf<String>()

    override fun bind(request: BindRequest) {
        val worker = request.workerIdentityId
        check(worker !in unbound) { "Worker `$worker` is unbound. Issue a new worker identity, then bind it." }
        check(bindings.getOrPut(worker) { request } == request) {
            "Worker `$worker` is bound with another request. Unbind it, then bind a new worker identity."
        }
    }

    override fun unbind(workerIdentityId: String) {
        bindings.remove(workerIdentityId)
        unbound.add(workerIdentityId)
    }

    fun bindingOf(workerIdentityId: String): BindRequest? = bindings[workerIdentityId]
}
