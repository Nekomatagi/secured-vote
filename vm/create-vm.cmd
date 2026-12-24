@echo off
rem Makes the VM and installs the vote service. Needs Multipass: https://multipass.run
where multipass >nul 2>nul || (echo Multipass is not installed yet. Get it from https://multipass.run & pause & exit /b 1)
multipass info secured-vote >nul 2>nul && (echo The VM "secured-vote" already exists. Nothing was changed. & pause & exit /b 1)
multipass launch 24.04 --name secured-vote --cpus 1 --memory 1G --disk 8G || (pause & exit /b 1)
multipass transfer --recursive "%~dp0.." secured-vote:/home/ubuntu/secured-vote || (pause & exit /b 1)
multipass exec secured-vote -- sudo bash /home/ubuntu/secured-vote/vm/setup.sh || (pause & exit /b 1)
echo.
echo Done. Next: README.md, step 4.
pause
