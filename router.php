<?php
$path=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);
if($path==='/')$path='/index.html';
if(!in_array($path,['/index.html','/api.php','/preview.php','/card-view.js','/inspect.js','/build-counts.js','/parts.js','/samples.json'],true)){http_response_code(404);exit;}
$file=__DIR__.'/Bl4ItemCards'.$path;
if(str_ends_with($path,'.php')){require $file;return;}
header('Content-Type: '.['html'=>'text/html','js'=>'text/javascript','json'=>'application/json'][pathinfo($file,PATHINFO_EXTENSION)]);
readfile($file);
