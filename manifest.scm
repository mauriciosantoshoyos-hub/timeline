;; Development environment for Guix. See "Running in a Guix shell" in README.md.
;;
;;   guix shell --container --network --emulate-fhs -m manifest.scm
;;
;; --emulate-fhs is there because npm installs prebuilt native binaries
;; (libSQL, esbuild, rollup) that expect /lib and /lib64 to exist.
(specifications->manifest
 (list "node"          ; Check that your channel supplies Node.js 26+ (also provides npm)
       "gcc-toolchain" ; libstdc++ / libgcc_s for the prebuilt libSQL binary
       "bash"
       "coreutils"
       "findutils"
       "grep"
       "sed"
       "git"
       "nss-certs"))   ; TLS certificates so npm/pnpm can download packages
