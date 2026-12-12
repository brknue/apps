@echo off
cd /d "%~dp0"
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /optimize+ /out:Atlas.exe /resource:index.html,Atlas.html /reference:System.Windows.Forms.dll Atlas.cs
exit /b %errorlevel%
