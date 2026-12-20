#!/bin/bash

cd $(dirname "$0")
cd ..

command_exists(){
  command -v "$1" &> /dev/null
}

if ! command_exists "ncu"; then
    echo "npm-check-updates is not installed"
    npm i -g npm-check-updates
else
    echo "ncu is installed"
fi

function updateDependencies {
  echo "updating dependencies..."
  ncu -u --cooldown 7 --reject "@lvce-editor/*" -x probot -x @babel/preset-typescript -x typescript -x @octokit/openapi-types &&
  ncu -u --filter "@lvce-editor/*"
}

                                                       updateDependencies &&
cd packages/app                                   && updateDependencies && cd ../.. &&
cd packages/build                                 && updateDependencies && cd ../.. &&
cd packages/exec-worker                           && updateDependencies && cd ../.. &&
cd packages/migrations                            && updateDependencies && cd ../.. &&
cd packages/github-worker                         && updateDependencies && cd ../.. &&

npm install

echo "Great Success!"

sleep 2
