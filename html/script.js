function calculate(operation) {

    let a = Number(document.getElementById("num1").value);
    let b = Number(document.getElementById("num2").value);
    let result;

    if (operation == "sum")
        result = a + b;

    else if (operation == "product")
        result = a * b;

    else if (operation == "difference")
        result = a - b;

    else if (operation == "quotient")
        result = a / b;

    else if (operation == "remainder")
        result = a % b;

    else if (operation == "power")
        result = Math.pow(a, b);

    else if (operation == "square")
        result = a * a;

    else if (operation == "sqrt")
        result = Math.sqrt(a);

    document.getElementById("result").innerHTML= "Result: " + result;
}