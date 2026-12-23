package dev.kore.agentruntime.sandbox

interface SignInPort {
    fun hasSignedIn(id: String): Boolean

    fun signOut(id: String)
}

object NoSignIn : SignInPort {
    override fun hasSignedIn(id: String): Boolean = false

    override fun signOut(id: String): Unit = throw NoSignOutAdapter()
}

class NoSignOutAdapter : IllegalStateException("No sign-out adapter is set. Ask the owner of agent-runtime to set one.")
