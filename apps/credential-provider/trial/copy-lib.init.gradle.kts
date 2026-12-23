allprojects {
    afterEvaluate {
        if (plugins.hasPlugin("java")) {
            val isGrants = name == "grants"
            val classpathName = if (isGrants) "testRuntimeClasspath" else "runtimeClasspath"
            val outDir = System.getenv("TRIAL_LIB_DIR") ?: "${layout.buildDirectory.get()}/trial"
            val sets = extensions.getByType(org.gradle.api.tasks.SourceSetContainer::class.java)
            tasks.register("copyTrialLib", org.gradle.api.tasks.Copy::class.java) {
                dependsOn("classes")
                if (isGrants) {
                    dependsOn("testClasses")
                }
                destinationDir = file(outDir)
                into("lib") {
                    from(configurations.getByName(classpathName))
                }
                into("classes") {
                    from(sets.getByName("main").output)
                    if (isGrants) {
                        from(sets.getByName("test").output)
                    }
                }
            }
        }
    }
}
