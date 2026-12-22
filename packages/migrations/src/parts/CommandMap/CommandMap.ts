import { addContributingSectionToReadme } from '../AddContributingSectionToReadme/AddContributingSectionToReadme.ts'
import { addDevcontainerJson } from '../AddDevcontainerJson/AddDevcontainerJson.ts'
import { addEslint } from '../AddEslint/AddEslint.ts'
import { addEslintConfig } from '../AddEslintConfig/AddEslintConfig.ts'
import { addGitattributes } from '../AddGitattributes/AddGitattributes.ts'
import { addLintScript } from '../AddLintScript/AddLintScript.ts'
import { addOidcPermissionsToWorkflow } from '../AddOidcPermissionsToWorkflow/AddOidcPermissionsToWorkflow.ts'
import { addRepositoryLink } from '../AddRepositoryLink/AddRepositoryLink.ts'
import { cleanPackageJson } from '../CleanPackageJson/CleanPackageJson.ts'
import { computeEnsureLernaExcludedContent } from '../ComputeEnsureLernaExcludedContent/ComputeEnsureLernaExcludedContent.ts'
import { createPrereleaseBeforeRelease } from '../CreatePrereleaseBeforeRelease/CreatePrereleaseBeforeRelease.ts'
import { createReleaseIfNeeded } from '../CreateReleaseIfNeeded/CreateReleaseIfNeeded.ts'
import { excludeDependencyFromUpdates } from '../ExcludeDependencyFromUpdates/ExcludeDependencyFromUpdates.ts'
import { getBranchProtection } from '../GetBranchProtection/GetBranchProtection.ts'
import { handleHelloWorld } from '../HandleHelloWorld/HandleHelloWorld.ts'
import { handleMigrationsList } from '../HandleMigrationsList/HandleMigrationsList.ts'
import { handleReleaseReleased } from '../HandleReleaseReleased/HandleReleaseReleased.ts'
import { initializePackageJson } from '../InitializePackageJson/InitializePackageJson.ts'
import { lintAndFix } from '../LintAndFix/LintAndFix.ts'
import { listCommands2 } from '../ListCommands2/ListCommands2.ts'
import { modernDirname } from '../ModernDirname/ModernDirname.ts'
import { modernizeBranchProtection } from '../ModernizeBranchProtection/ModernizeBranchProtection.ts'
import { modernizeMockrpcDisposal } from '../ModernizeMockrpcDisposal/ModernizeMockrpcDisposal.ts'
import { modernizeSpellcheck } from '../ModernizeSpellcheck/ModernizeSpellcheck.ts'
import { modernizeStaticBuild } from '../ModernizeStaticBuild/ModernizeStaticBuild.ts'
import { modernizeTsconfig } from '../ModernizeTsconfig/ModernizeTsconfig.ts'
import { modernizeTypescript } from '../ModernizeTypescript/ModernizeTypescript.ts'
import { multiMigrations } from '../MultiMigrations/MultiMigrations.ts'
import { planOrgEslintUpdatesMigration } from '../PlanOrgEslintUpdates/PlanOrgEslintUpdates.ts'
import { planOrgReleaseTagsMigration } from '../PlanOrgReleaseTags/PlanOrgReleaseTags.ts'
import { planTypingBenchmarkUpdate } from '../PlanTypingBenchmarkUpdate/PlanTypingBenchmarkUpdate.ts'
import { removeGitpod } from '../RemoveGitpod/RemoveGitpod.ts'
import { removeGitpodSection } from '../RemoveGitpodSection/RemoveGitpodSection.ts'
import { removeGitpodyml } from '../RemoveGitpodyml/RemoveGitpodyml.ts'
import { removeNpmTokenFromWorkflow } from '../RemoveNpmTokenFromWorkflow/RemoveNpmTokenFromWorkflow.ts'
import { runLintInCi } from '../RunLintInCi/RunLintInCi.ts'
import { updateActionsLock } from '../UpdateActionsLock/UpdateActionsLock.ts'
import { updateAllDependencies } from '../UpdateAllDependencies/UpdateAllDependencies.ts'
import { updateBuiltinExtensionsBatch } from '../UpdateBuiltinExtensionsBatch/UpdateBuiltinExtensionsBatch.ts'
import { updateCiVersions } from '../UpdateCiVersions/UpdateCiVersions.ts'
import { updateDependencies } from '../UpdateDependencies/UpdateDependencies.ts'
import { updateEslintDependencies } from '../UpdateEslintDependencies/UpdateEslintDependencies.ts'
import { updateGithubActions } from '../UpdateGithubActions/UpdateGithubActions.ts'
import { updateNodeVersion } from '../UpdateNodeVersion/UpdateNodeVersion.ts'
import { updatePackageLockFile } from '../UpdatePackageLockFile/UpdatePackageLockFile.ts'
import { updateSpecificDependencies } from '../UpdateSpecificDependencies/UpdateSpecificDependencies.ts'
import { updateSpecificDependency } from '../UpdateSpecificDependency/UpdateSpecificDependency.ts'
import { updateStartupBenchmarkVersions } from '../UpdateStartupBenchmarkVersions/UpdateStartupBenchmarkVersions.ts'
import { updateWebsiteConfig } from '../UpdateWebsiteConfig/UpdateWebsiteConfig.ts'
import { wrapCommand, wrapCommandWithoutClone, wrapResponseCommand } from '../WrapCommand/WrapCommand.ts'

export const commandMap = {
  '/hello-world': wrapResponseCommand(handleHelloWorld),
  '/meta/list-commands-2': listCommands2,
  '/migrations2/add-contributing-section-to-readme': wrapCommand(addContributingSectionToReadme),
  '/migrations2/add-devcontainer-json': wrapCommand(addDevcontainerJson),
  '/migrations2/add-eslint': wrapCommand(addEslint),
  '/migrations2/add-eslint-config': wrapCommand(addEslintConfig),
  '/migrations2/add-gitattributes': wrapCommand(addGitattributes),
  '/migrations2/add-lint-script': wrapCommand(addLintScript),
  '/migrations2/add-oidc-permissions': wrapCommand(addOidcPermissionsToWorkflow),
  '/migrations2/add-repository-link': wrapCommand(addRepositoryLink),
  '/migrations2/clean-package-json': wrapCommand(cleanPackageJson),
  '/migrations2/create-prerelease-before-release': wrapCommand(createPrereleaseBeforeRelease),
  '/migrations2/create-release-if-needed': wrapCommand(createReleaseIfNeeded),
  '/migrations2/ensure-lerna-excluded': wrapCommand(computeEnsureLernaExcludedContent),
  '/migrations2/exclude-dependency-from-updates': wrapCommand(excludeDependencyFromUpdates),
  '/migrations2/get-branch-protection': wrapCommand(getBranchProtection),
  '/migrations2/handle-release-released': wrapCommand(handleReleaseReleased),
  '/migrations2/initialize-package-json': wrapCommand(initializePackageJson),
  '/migrations2/js/modern-dirname': wrapCommand(modernDirname),
  '/migrations2/lint-and-fix': wrapCommand(lintAndFix),
  '/migrations2/list': wrapResponseCommand(handleMigrationsList),
  '/migrations2/modernize-branch-protection': wrapCommand(modernizeBranchProtection),
  '/migrations2/modernize-mock-rpc-disposal': wrapCommand(modernizeMockrpcDisposal),
  '/migrations2/modernize-spellcheck': wrapCommand(modernizeSpellcheck),
  '/migrations2/modernize-static-build': wrapCommand(modernizeStaticBuild),
  '/migrations2/modernize-tsconfig': wrapCommand(modernizeTsconfig),
  '/migrations2/modernize-typescript': wrapCommand(modernizeTypescript),
  '/migrations2/plan-org-eslint-updates': wrapCommandWithoutClone(planOrgEslintUpdatesMigration),
  '/migrations2/plan-org-release-tags': planOrgReleaseTagsMigration,
  '/migrations2/plan-typing-benchmark-update': wrapCommand(planTypingBenchmarkUpdate),
  '/migrations2/remove-gitpod': wrapCommand(removeGitpod),
  '/migrations2/remove-gitpod-section': wrapCommand(removeGitpodSection),
  '/migrations2/remove-gitpod-yml': wrapCommand(removeGitpodyml),
  '/migrations2/remove-npm-token': wrapCommand(removeNpmTokenFromWorkflow),
  '/migrations2/run-lint-in-ci': wrapCommand(runLintInCi),
  '/migrations2/update-actions-lock': wrapCommand(updateActionsLock),
  '/migrations2/update-all-dependencies': wrapCommand(updateAllDependencies),
  '/migrations2/update-builtin-extensions': wrapCommand(updateBuiltinExtensionsBatch),
  '/migrations2/update-ci-versions': wrapCommand(updateCiVersions),
  '/migrations2/update-dependencies': wrapCommand(updateDependencies),
  '/migrations2/update-eslint-dependencies': wrapCommand(updateEslintDependencies),
  '/migrations2/update-github-actions': wrapCommand(updateGithubActions),
  '/migrations2/update-node-version': wrapCommand(updateNodeVersion),
  '/migrations2/update-package-lock-file': wrapCommand(updatePackageLockFile),
  '/migrations2/update-specific-dependencies': wrapCommand(updateSpecificDependencies),
  '/migrations2/update-specific-dependency': wrapCommand(updateSpecificDependency),
  '/migrations2/update-startup-benchmark-versions': wrapCommand(updateStartupBenchmarkVersions),
  '/migrations2/update-website-config': wrapCommand(updateWebsiteConfig),
  '/multi-migrations/generic': wrapCommand(multiMigrations),
}
