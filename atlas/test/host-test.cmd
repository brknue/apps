@echo off
rem Builds HostTest.exe next to this script. Pass the same WebView2 Core dll path as build.cmd.
cd /d "%~dp0"
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /platform:x64 /out:HostTest.exe /reference:System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,System.Net.Http.dll,System.Web.Extensions.dll,System.Security.dll "/reference:%~1" HostTest.cs ..\Bridge.cs
exit /b %errorlevel%
