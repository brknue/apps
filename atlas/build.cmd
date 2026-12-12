@echo off
setlocal
cd /d "%~dp0"
set "CORE=%~1"
if not defined CORE set "CORE=sdk\lib\net45\Microsoft.Web.WebView2.Core.dll"
if not exist "%CORE%" (
 echo Pass the path to the Microsoft.Web.WebView2.Core.dll from Microsoft.Web.WebView2 1.0.864.35 for .NET Framework.
 exit /b 1
)
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /out:Atlas.exe /resource:index.html,Atlas.html /reference:System.Windows.Forms.dll,System.Drawing.dll,System.IO.Compression.dll "/reference:%CORE%" Atlas.cs
exit /b %errorlevel%
