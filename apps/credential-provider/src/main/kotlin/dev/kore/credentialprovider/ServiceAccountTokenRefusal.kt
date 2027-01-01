package dev.kore.credentialprovider

import java.io.IOException
import java.nio.file.NoSuchFileException
import java.nio.file.Path

internal fun requireNotServiceAccountToken(
    setting: String,
    path: Path,
    fix: String,
    serviceAccountDirs: List<Path> = OpenBaoSecretStore.SERVICE_ACCOUNT_DIRS,
) {
    val given = path.toAbsolutePath().normalize()
    val resolved = try {
        path.toRealPath()
    } catch (missing: NoSuchFileException) {
        given
    } catch (unresolved: IOException) {
        throw IllegalArgumentException(
            "$setting cannot be resolved at $path (${unresolved.javaClass.simpleName}), so the provider cannot show that it is not the default ServiceAccount token. $fix",
            unresolved,
        )
    }
    require(serviceAccountDirs.none { given.startsWith(it) || resolved.startsWith(it) }) {
        "$setting is the default ServiceAccount token, which also works against the Kubernetes API. $fix"
    }
}
