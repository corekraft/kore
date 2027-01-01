package dev.kore.credentialprovider

import java.io.IOException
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
    } catch (missing: IOException) {
        given
    }
    require(serviceAccountDirs.none { given.startsWith(it) || resolved.startsWith(it) }) {
        "$setting is the default ServiceAccount token, which also works against the Kubernetes API. $fix"
    }
}
