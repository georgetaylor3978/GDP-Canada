@echo off
echo Adding new data and updating repository...
git add .
git commit -m "Update GDP Canada Data & Dashboard"
git push origin main
echo.
echo Dashboard updated successfully!
pause
