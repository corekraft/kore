package dev.kore.agentruntime.sandbox

interface SignInPort {
    fun hasSignedIn(id: String): Boolean

    fun signOut(id: String)
}

object NoSignIn : SignInPort {
    override fun hasSignedIn(id: String): Boolean = false

    override fun signOut(id: String): Unit = error("No sign-out adapter is set.")
}
