@echo off
setlocal
rem Makes the VM and installs the vote service. Needs Multipass: https://multipass.run
for %%I in ("%~dp0..") do set "SRC=%%~fI"
if not exist "%SRC%\vm\setup.sh" (echo Unzip the whole folder first, then run this again. & pause & exit /b 1)
where multipass >nul 2>nul || (echo Multipass is not installed yet. Get it from https://multipass.run & pause & exit /b 1)
multipass info secured-vote >nul 2>nul && (echo The VM "secured-vote" already exists. Nothing was changed. & pause & exit /b 1)
echo Making the VM. The first time takes a few minutes...
multipass launch 24.04 --name secured-vote --cpus 1 --memory 1G --disk 8G || goto failed
multipass transfer --recursive "%SRC%" secured-vote:/home/ubuntu/secured-vote || goto failed
multipass exec secured-vote -- sudo bash /home/ubuntu/secured-vote/vm/setup.sh || goto failed
echo.
echo Done. Next: README.md, setup step 3.
pause
exit /b 0
:failed
echo.
echo It stopped at the step above. Please send Claude a screenshot of this window.
pause
exit /b 1
