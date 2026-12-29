{
  description = "Kinlight: a family tree drawn as a night sky, one star per person.";

  inputs.nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";

  outputs =
    { nixpkgs, self }:
    let
      docsUrl = "https://jmoo.github.io/kinlight/docs/";
      eachSystem =
        f:
        nixpkgs.lib.genAttrs [
          "aarch64-darwin"
          "aarch64-linux"
          "x86_64-linux"
        ] (system: f nixpkgs.legacyPackages.${system});
      repoUrl = "https://github.com/jmoo/kinlight";
    in
    {
      apps = eachSystem (pkgs: {
        default = {
          meta.description = "run kinlight; with no arguments, show the example family";
          program = "${
            pkgs.writeShellApplication {
              name = "kinlight-run";
              runtimeInputs = [ self.packages.${pkgs.stdenv.hostPlatform.system}.default ];
              text = ''
                if [ "$#" -eq 0 ]; then
                  exec kinlight serve --open
                fi
                exec kinlight "$@"
              '';
            }
          }/bin/kinlight-run";
          type = "app";
        };
      });

      checks = eachSystem (pkgs: {
        inherit (self.packages.${pkgs.stdenv.hostPlatform.system}) docs site;
        tests = self.packages.${pkgs.stdenv.hostPlatform.system}.default.overrideAttrs (old: {
          name = "kinlight-tests";
          buildPhase = ''
            ${old.buildPhase}
            npm run typecheck
            npm test
          '';
        });
      });

      devShells = eachSystem (pkgs: {
        default = pkgs.mkShell {
          packages = [
            pkgs.mdbook
            pkgs.nodejs_22
          ];
        };
      });

      formatter = eachSystem (
        pkgs:
        pkgs.writeShellApplication {
          name = "kinlight-fmt";
          runtimeInputs = [ pkgs.nixfmt-rfc-style ];
          text = ''
            if [ "$#" -eq 0 ]; then
              set -- flake.nix
            fi
            exec nixfmt "$@"
          '';
        }
      );

      packages = eachSystem (
        pkgs:
        let
          inherit (pkgs) lib;
          kinlight = pkgs.buildNpmPackage {
            pname = "kinlight";
            version = "0.1.0";

            src = lib.fileset.toSource {
              fileset = lib.fileset.unions [
                ./examples
                ./package-lock.json
                ./package.json
                ./packages
                ./tsconfig.base.json
              ];
              root = ./.;
            };

            npmDepsHash = "sha256-QsxWtJVS/8J9lxYKaEPrpoGw2CMif/q25XeRUxsiqwM=";
            nodejs = pkgs.nodejs_22;
            nativeBuildInputs = [ pkgs.makeWrapper ];

            buildPhase = ''
              runHook preBuild
              npm run build -w @kinlight/viewer -w kinlight
              runHook postBuild
            '';

            # sharp is the one dependency left outside the bundled command, with
            # the platform binary npm chose for this system.
            installPhase = ''
              runHook preInstall
              lib=$out/lib/kinlight
              mkdir -p $lib/node_modules/@img $out/bin
              cp packages/cli/package.json $lib/
              cp -r packages/cli/dist $lib/dist
              cp -r packages/viewer/dist $lib/viewer
              cp -r examples/roosevelt $lib/example
              cp -rL node_modules/sharp node_modules/detect-libc node_modules/semver $lib/node_modules/
              cp -rL node_modules/@img/. $lib/node_modules/@img/
              makeWrapper ${pkgs.nodejs_22}/bin/node $out/bin/kinlight --add-flags $lib/dist/kinlight.js
              runHook postInstall
            '';

            meta = {
              description = "A family tree drawn as a night sky";
              homepage = repoUrl;
              license = lib.licenses.agpl3Plus;
              mainProgram = "kinlight";
            };
          };
        in
        {
          default = kinlight;

          docs = pkgs.runCommand "kinlight-docs" { nativeBuildInputs = [ pkgs.mdbook ]; } ''
            mdbook build ${./docs} --dest-dir $out
          '';

          site = pkgs.runCommand "kinlight-site" { nativeBuildInputs = [ kinlight ]; } ''
            export HOME=$TMPDIR
            kinlight site ${./examples/roosevelt} --demo --docs ${docsUrl} --repo ${repoUrl} --out $out
            cp -r ${self.packages.${pkgs.stdenv.hostPlatform.system}.docs} $out/docs
            # Pages answers every unknown address, at any depth, with the root 404.html.
            # The book's own page names its files from the book's address, so it works there.
            cp $out/docs/404.html $out/404.html
          '';
        }
      );
    };
}
